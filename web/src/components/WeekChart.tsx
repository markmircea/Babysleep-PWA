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

const BODY_HEIGHT = 360; // column body height in px (per contract)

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
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 6 }}>
        {/* Left hour axis */}
        <div
          style={{
            position: 'relative',
            width: 28,
            flex: '0 0 auto',
            marginTop: 22, // align body top with column bodies (under headers)
            height: BODY_HEIGHT,
          }}
        >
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
                flex: '1 0 40px',
                minWidth: 40,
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
                  height: BODY_HEIGHT,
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
