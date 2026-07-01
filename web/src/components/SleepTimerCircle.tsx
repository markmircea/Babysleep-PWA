import { useState, type CSSProperties } from 'react';
import type { Session } from '../api/types';
import {
  useBaby,
  useActiveSession,
  useTodaySessions,
  useStartSleep,
  useStopSleep,
} from '../api/hooks';
import { useElapsed } from '../hooks/useElapsed';
import {
  formatClock,
  formatElapsed,
  formatDuration,
  formatRelative,
} from '../lib/format';
import { SleepEditSheet } from '../components/SleepEditSheet';

type SheetState = { mode: 'add' | 'edit'; session?: Session } | null;

interface SleepTimerCircleProps {
  babyId: number;
}

/** Classify a start instant as nap/night the SAME way the server does
 *  (server/src/lib/napType.ts), so the optimistic label matches the committed
 *  session instead of always showing "Nap" then flipping to "Night sleep".
 *  Start-only (a brand-new sleep has no end yet), so the past-midnight rule
 *  the server applies on stop isn't relevant here. */
function classifyLocal(date: Date, tz: string, earliestBedtime: string): 'nap' | 'night' {
  const parts = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
    timeZone: tz,
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === 'hour')?.value) % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value) || 0;
  const [eh, em] = earliestBedtime.split(':').map(Number);
  const earliestMin = (Number.isFinite(eh) ? eh : 19) * 60 + (Number.isFinite(em) ? em : 0);
  if (h < 5) return 'night';
  return h * 60 + m >= earliestMin ? 'night' : 'nap';
}

export function SleepTimerCircle({ babyId }: SleepTimerCircleProps) {
  const [sheet, setSheet] = useState<SheetState>(null);

  const { data: baby } = useBaby(babyId);
  const activeQuery = useActiveSession(babyId);
  const todayQuery = useTodaySessions(babyId);
  const start = useStartSleep(babyId);
  const stop = useStopSleep(babyId);

  const active = activeQuery.data?.active ?? null;
  const elapsed = useElapsed(active ? active.startTime : null);

  // Most recently ENDED session (for the "last sleep" summary line).
  const sessions = todayQuery.data ?? [];
  const lastEnded = sessions
    .filter((s) => s.endTime != null)
    .sort(
      (a, b) =>
        new Date(b.endTime as string).getTime() -
        new Date(a.endTime as string).getTime(),
    )[0];

  const startSleep = () => {
    // Pass the locally-classified type so the optimistic session matches what
    // the server commits (the /start route honors an explicit type).
    const type = baby
      ? classifyLocal(new Date(), baby.timezone, baby.settings.targetBedtimeEarliest)
      : undefined;
    start.mutate({ type });
  };

  // First load with no cached active session yet → skeleton, NOT a fake idle
  // START (which could prompt a double-start tap while the baby is asleep).
  if (activeQuery.data === undefined && activeQuery.isLoading) {
    return (
      <div className="bs-timer card card--hero">
        <div className="bs-timer-circle--skeleton skeleton" aria-hidden="true" />
        <div className="bs-timer-units">Loading…</div>
      </div>
    );
  }

  // Hard error before any data arrives → explicit retry, not an actionable idle.
  if (activeQuery.data === undefined && activeQuery.isError) {
    return (
      <div className="bs-timer card">
        <div className="bs-timer-error">
          <span>Couldn’t load sleep status.</span>
          <button type="button" className="btn-ghost" onClick={() => activeQuery.refetch()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const pending = !!active && active.id < 0; // optimistic start in flight
  const isNight = active?.type === 'night';
  const runningStyle = (
    isNight
      ? { '--ring': 'var(--cyan)', '--glow': 'rgba(40, 198, 230, 0.45)' }
      : { '--ring': 'var(--lightblue)', '--glow': 'rgba(191, 234, 247, 0.5)' }
  ) as CSSProperties;

  return (
    <div className="bs-timer card card--hero">
      {active ? (
        <>
          <button
            type="button"
            className="bs-edit-chip"
            onClick={() => setSheet({ mode: 'edit', session: active })}
            disabled={pending}
            aria-label={`Edit start time (fell asleep ${formatClock(active.startTime)})`}
          >
            <span aria-hidden="true">🕐</span>
            Fell asleep {formatClock(active.startTime)}
            <span className="bs-edit-chip-hint" aria-hidden="true">
              Edit ✎
            </span>
          </button>

          <div className="bs-timer-time">{formatElapsed(elapsed)}</div>
          <div className="bs-timer-units">HOURS · MIN · SEC</div>

          <button
            type="button"
            className={`bs-timer-circle running${pending ? ' is-pending' : ''}`}
            style={runningStyle}
            onClick={() => stop.mutate({ id: active.id })}
            disabled={stop.isPending || pending}
            aria-label={
              pending
                ? 'Saving…'
                : `Stop sleep (running ${formatDuration(Math.floor(elapsed / 60000))})`
            }
          >
            <span aria-hidden="true">■</span>
            <span>STOP</span>
          </button>

          <div role="status">
            {pending ? (
              <span className="timer-status">Saving…</span>
            ) : (
              <span className={`type-pill ${isNight ? 'type-pill--night' : 'type-pill--nap'}`}>
                {isNight ? '🌙 Night sleep' : '☀️ Nap'} · in progress
              </span>
            )}
          </div>

          {stop.isError && (
            <p className="error" role="alert">
              Couldn’t stop sleep — tap STOP to try again.
            </p>
          )}
        </>
      ) : (
        <>
          <div className="timer-status" role="status">
            Not sleeping
          </div>

          <button
            type="button"
            className="bs-timer-circle"
            onClick={startSleep}
            disabled={start.isPending || !baby}
            aria-label="Start sleep"
          >
            <span aria-hidden="true">►</span>
            <span>START</span>
          </button>

          {lastEnded ? (
            <button
              type="button"
              className="bs-edit-chip"
              onClick={() => setSheet({ mode: 'edit', session: lastEnded })}
              aria-label={`Edit last sleep (${
                lastEnded.type === 'night' ? 'night' : 'nap'
              }, ${formatRelative(lastEnded.endTime as string)}, ${formatDuration(
                lastEnded.durationMinutes ?? 0,
              )})`}
            >
              <span aria-hidden="true">{lastEnded.type === 'night' ? '🌙' : '☀️'}</span>
              {formatRelative(lastEnded.endTime as string)} • last{' '}
              {formatDuration(lastEnded.durationMinutes ?? 0)}
              <span className="bs-edit-chip-hint" aria-hidden="true">
                Edit ✎
              </span>
            </button>
          ) : (
            <div className="bs-timer-units">No sleep logged yet</div>
          )}

          <button
            type="button"
            className="btn-ghost"
            onClick={() => setSheet({ mode: 'add' })}
          >
            ＋ Add past sleep
          </button>

          {start.isError && (
            <p className="error" role="alert">
              Couldn’t start sleep — tap START to try again.
            </p>
          )}
        </>
      )}

      {sheet && (
        <SleepEditSheet
          babyId={babyId}
          mode={sheet.mode}
          session={sheet.session}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}

export default SleepTimerCircle;
