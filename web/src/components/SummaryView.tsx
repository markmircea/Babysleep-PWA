import type { SummaryStats } from '../lib/reports';
import { minutesToClock } from '../lib/reports';
import { formatDuration } from '../lib/format';

interface SummaryViewProps {
  stats: SummaryStats;
  rangeLabel: string;
}

interface Stat {
  label: string;
  value: string;
}

const DASH = '—';

/** Format a minute-duration stat, showing "—" when null/0. */
function dur(min: number | null): string {
  if (min == null || min === 0) return DASH;
  return formatDuration(min);
}

/** Format a minutes-of-day clock stat, showing "—" when null. */
function clock(min: number | null): string {
  if (min == null) return DASH;
  return minutesToClock(min);
}

/** Format the average-naps stat, showing "—" when 0. */
function naps(n: number): string {
  if (!n) return DASH;
  return String(n);
}

/**
 * Averages over the selected range as a grid of stat cards. Durations use
 * formatDuration; bedtime/wake use minutesToClock; missing data shows "—".
 */
export default function SummaryView({ stats, rangeLabel }: SummaryViewProps) {
  const cards: Stat[] = [
    { label: 'Avg total sleep', value: dur(stats.avgTotalMin) },
    { label: 'Avg night', value: dur(stats.avgNightMin) },
    { label: 'Avg day naps', value: dur(stats.avgNapMin) },
    { label: 'Avg # naps', value: naps(stats.avgNaps) },
    { label: 'Avg bedtime', value: clock(stats.avgBedtimeMin) },
    { label: 'Avg wake', value: clock(stats.avgWakeMin) },
    { label: 'Avg wake window', value: dur(stats.avgWakeWindowMin) },
    { label: 'Longest wake window', value: dur(stats.longestWakeWindowMin) },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="list-day-header">
        <span>{rangeLabel}</span>
        <span>{stats.days} days</span>
      </div>
      <div className="stat-grid">
        {cards.map((c) => (
          <div key={c.label} className="stat-card">
            <span style={{ fontSize: '1.4rem', fontWeight: 700 }}>{c.value}</span>
            <span className="muted" style={{ fontSize: '0.78rem' }}>
              {c.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
