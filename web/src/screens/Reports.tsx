import { useState } from 'react';
import type { Session } from '../api/types';
import { getBabyId } from '../api/client';
import { useSessionsRange } from '../api/hooks';
import {
  groupByDay,
  summarize,
  localDateKey,
  type DayGroup,
} from '../lib/reports';
import WeekChart from '../components/WeekChart';
import DayTimeline from '../components/DayTimeline';
import SleepList from '../components/SleepList';
import SummaryView from '../components/SummaryView';
import SleepEditSheet from '../components/SleepEditSheet';

type View = 'week' | 'day' | 'list' | 'summary';
type SheetState = null | { mode: 'add' | 'edit'; session?: Session };

const VIEWS: { id: View; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
  { id: 'list', label: 'List' },
  { id: 'summary', label: 'Summary' },
];

/** Local Date at 00:00:00 for the same calendar day as `d`. */
function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

/** A new Date `n` days offset from `d` (keeps local clock time). */
function addDays(d: Date, n: number): Date {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
}

/** Short label for a single local date, e.g. "Tue Jun 16". */
function dayLabel(d: Date): string {
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** Compact label for a date without weekday, e.g. "Jun 16". */
function shortDate(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function Reports() {
  // App.tsx only renders this once a babyId is stored, so this is non-null.
  const babyId = getBabyId() as number;

  const [view, setView] = useState<View>('week');
  const [anchor, setAnchor] = useState<Date>(() => new Date());
  const [sheet, setSheet] = useState<SheetState>(null);

  // How many days the current view spans, ending on the anchor day.
  const spanDays = view === 'day' ? 1 : view === 'week' ? 7 : 30;
  const rangeStartDay = startOfDay(addDays(anchor, -(spanDays - 1)));
  // `to` extends to 06:00 the morning after the anchor so late-night sleep
  // that belongs to the anchor day's chart window is included.
  const toDate = (() => {
    const c = startOfDay(addDays(anchor, 1));
    c.setHours(6, 0, 0, 0);
    return c;
  })();
  const fromIso = rangeStartDay.toISOString();
  const toIso = toDate.toISOString();

  const { data: sessions, isLoading, isError } = useSessionsRange(babyId, fromIso, toIso);

  const groups: DayGroup[] = groupByDay(sessions ?? []);
  const groupsByDate: Record<string, DayGroup> = {};
  for (const g of groups) groupsByDate[g.date] = g;

  // For the week view, the 7 columns (even days with no sleep).
  const weekDateKeys: string[] = [];
  for (let i = 0; i < 7; i++) {
    weekDateKeys.push(localDateKey(addDays(rangeStartDay, i).toISOString()));
  }

  const selectedDate = localDateKey(anchor.toISOString());

  // --- anchor navigation (never into the future past today) ---
  const today = startOfDay(new Date());
  const step = view === 'day' ? 1 : 7;
  const canGoForward = startOfDay(anchor).getTime() < today.getTime();

  function goBack() {
    setAnchor((a) => addDays(a, -step));
  }
  function goForward() {
    setAnchor((a) => {
      const next = addDays(a, step);
      // Clamp so the anchor never moves past today.
      return startOfDay(next).getTime() > today.getTime() ? new Date() : next;
    });
  }

  // --- range label for the nav row / summary header ---
  function rangeLabel(): string {
    if (view === 'day') return dayLabel(anchor);
    return `${shortDate(rangeStartDay)} – ${shortDate(anchor)}`;
  }

  const isChartView = view === 'week' || view === 'day';

  return (
    <>
      <div className={`reports-screen${isChartView ? ' reports-screen--fill' : ''}`}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <h1 style={{ fontSize: '1.5rem' }}>Reports</h1>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => setSheet({ mode: 'add' })}
          style={{ minHeight: 'auto', padding: '8px 12px' }}
        >
          ＋ Add sleep
        </button>
      </header>

      {/* View tabs */}
      <div className="report-tabs" role="tablist" aria-label="Report view">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            className={view === v.id ? 'active' : ''}
            onClick={() => setView(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>

      {/* Anchor navigation */}
      <div className="report-nav">
        <button
          type="button"
          className="btn-ghost"
          onClick={goBack}
          aria-label="Previous"
        >
          ‹
        </button>
        <span className="muted" style={{ fontWeight: 600 }}>
          {rangeLabel()}
        </span>
        <button
          type="button"
          className="btn-ghost"
          onClick={goForward}
          disabled={!canGoForward}
          aria-label="Next"
        >
          ›
        </button>
      </div>

      {/* Body */}
      {isLoading ? (
        <p className="muted" style={{ textAlign: 'center', padding: '32px 0' }}>
          Loading…
        </p>
      ) : isError ? (
        <p className="muted" style={{ textAlign: 'center', padding: '32px 0' }}>
          Couldn’t load sleep history.
        </p>
      ) : view === 'week' ? (
        <WeekChart
          dateKeys={weekDateKeys}
          sessions={sessions ?? []}
          selectedDate={selectedDate}
          onSelectDay={(date) => {
            const [y, m, d] = date.split('-').map(Number);
            setAnchor(new Date(y, m - 1, d, 12, 0, 0, 0));
            setView('day');
          }}
        />
      ) : view === 'day' ? (
        <DayTimeline
          dateKey={selectedDate}
          group={groupsByDate[selectedDate]}
          onSelectSession={(s) => setSheet({ mode: 'edit', session: s })}
        />
      ) : view === 'list' ? (
        <SleepList
          groups={groups}
          onEdit={(s) => setSheet({ mode: 'edit', session: s })}
        />
      ) : (
        <SummaryView stats={summarize(groups)} rangeLabel={rangeLabel()} />
      )}
      </div>

      {sheet && (
        <SleepEditSheet
          babyId={babyId}
          mode={sheet.mode}
          session={sheet.session}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}
