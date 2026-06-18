// Phase D — Week chart: 7 selectable vertical 24h timeline columns.
// Uses sessionBand/gridHours/nowFraction from ../lib/reports. NAP=--lightblue,
// NIGHT=--cyan, now-line=--green. Mobile-first, dark theme.

import type { Session } from '../api/types';
import { sessionBand, gridHours, nowFraction } from '../lib/reports';

interface WeekChartProps {
  dateKeys: string[];
  sessions: Session[];
  selectedDate?: string;
  onSelectDay?: (date: string) => void;
}

/** Weekday + day-of-month from a YYYY-MM-DD dateKey, e.g. "Tue\n16". */
function columnHeader(dateKey: string): { weekday: string; day: string } {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  return {
    weekday: date.toLocaleDateString(undefined, { weekday: 'short' }),
    day: String(date.getDate()),
  };
}

export function WeekChart({
  dateKeys,
  sessions,
  selectedDate,
  onSelectDay,
}: WeekChartProps) {
  const grid = gridHours();

  return (
    <div className="chart-wrap">
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 6, flex: '1 1 auto', minHeight: 0 }}>
        {/* Left hour axis: a spacer matching the column header height, then a
            label area that fills the rest (so labels line up with the bodies). */}
        <div
          style={{
            width: 28,
            flex: '0 0 auto',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div style={{ height: 22, flex: '0 0 auto' }} />
          <div style={{ position: 'relative', flex: '1 1 auto', minHeight: 0 }}>
            {grid.map((g) => (
              <span
                key={g.frac}
                style={{
                  position: 'absolute',
                  top: `${g.frac * 100}%`,
                  right: 2,
                  transform: 'translateY(-50%)',
                  fontSize: '0.6rem',
                  color: 'var(--muted)',
                  whiteSpace: 'nowrap',
                }}
              >
                {g.label}
              </span>
            ))}
          </div>
        </div>

        {/* Day columns */}
        {dateKeys.map((dateKey) => {
          const head = columnHeader(dateKey);
          const isSelected = dateKey === selectedDate;
          const now = nowFraction(dateKey);

          return (
            <button
              key={dateKey}
              type="button"
              onClick={() => onSelectDay?.(dateKey)}
              style={{
                // Shrink-to-fit so all 7 days fit the screen width — no sideways scroll.
                flex: '1 1 0',
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                padding: 0,
                background: 'transparent',
                border: 'none',
                cursor: onSelectDay ? 'pointer' : 'default',
                color: 'inherit',
              }}
            >
              {/* Header */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  lineHeight: 1.05,
                }}
              >
                <span
                  style={{
                    fontSize: '0.6rem',
                    color: isSelected ? 'var(--green)' : 'var(--muted)',
                    textTransform: 'uppercase',
                  }}
                >
                  {head.weekday}
                </span>
                <span
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: isSelected ? 'var(--green)' : 'var(--text)',
                  }}
                >
                  {head.day}
                </span>
              </div>

              {/* Column body */}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  flex: '1 1 auto',
                  minHeight: 0,
                  background: 'var(--card)',
                  borderRadius: 8,
                  border: isSelected
                    ? '1px solid var(--green)'
                    : '1px solid var(--card-2)',
                  boxShadow: isSelected
                    ? 'inset 0 0 0 9999px rgba(168, 216, 74, 0.08)'
                    : 'none',
                  overflow: 'hidden',
                }}
              >
                {/* Gridlines */}
                {grid.map((g) => (
                  <div
                    key={g.frac}
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: `${g.frac * 100}%`,
                      height: 1,
                      background: 'var(--card-2)',
                      opacity: 0.6,
                    }}
                  />
                ))}

                {/* Session blocks — any session overlapping this day's window,
                    so an overnight sleep shows in both its evening column and
                    the next morning's column. */}
                {sessions.map((s) => {
                  const band = sessionBand(s, dateKey);
                  if (!band) return null;
                  const top = band.y0 * 100;
                  const height = Math.max((band.y1 - band.y0) * 100, 0.5);
                  const color =
                    s.type === 'night' ? 'var(--cyan)' : 'var(--lightblue)';
                  return (
                    <div
                      key={s.id}
                      style={{
                        position: 'absolute',
                        left: 3,
                        right: 3,
                        top: `${top}%`,
                        height: `${height}%`,
                        background: color,
                        borderRadius: 4,
                        minHeight: 2,
                      }}
                    />
                  );
                })}

                {/* Now line */}
                {now != null && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: `${now * 100}%`,
                      height: 2,
                      background: 'var(--green)',
                    }}
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default WeekChart;
