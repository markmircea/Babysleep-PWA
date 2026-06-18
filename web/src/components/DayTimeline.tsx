// Phase D — Day timeline: one full-width vertical 24h timeline for a single day.
// Uses sessionBand/gridHours/nowFraction from ../lib/reports. NAP=--lightblue,
// NIGHT=--cyan, now-line=--green. Blocks are clickable to edit a session.

import type { Session } from '../api/types';
import type { DayGroup } from '../lib/reports';
import { sessionBand, gridHours, nowFraction, sessionMinutes } from '../lib/reports';
import { formatClock, formatDuration } from '../lib/format';

interface DayTimelineProps {
  dateKey: string;
  group?: DayGroup;
  onSelectSession?: (s: Session) => void;
}

const BODY_HEIGHT = 460; // taller single-day column (per contract)

export function DayTimeline({ dateKey, group, onSelectSession }: DayTimelineProps) {
  const grid = gridHours();
  const now = nowFraction(dateKey);
  const sessions = group?.sessions ?? [];

  return (
    <div className="chart-wrap">
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 8 }}>
        {/* Left hour axis */}
        <div
          style={{
            position: 'relative',
            width: 34,
            flex: '0 0 auto',
            height: BODY_HEIGHT,
          }}
        >
          {grid.map((g) => (
            <span
              key={g.frac}
              style={{
                position: 'absolute',
                top: `${g.frac * 100}%`,
                right: 4,
                transform: 'translateY(-50%)',
                fontSize: '0.65rem',
                color: 'var(--muted)',
                whiteSpace: 'nowrap',
              }}
            >
              {g.label}
            </span>
          ))}
        </div>

        {/* Full-width column body */}
        <div
          style={{
            position: 'relative',
            flex: '1 1 auto',
            height: BODY_HEIGHT,
            background: 'var(--card)',
            borderRadius: 12,
            border: '1px solid var(--card-2)',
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

          {/* Empty state */}
          {sessions.length === 0 && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--muted)',
                fontSize: '0.85rem',
              }}
            >
              No sleep logged
            </div>
          )}

          {/* Session blocks (clickable) */}
          {sessions.map((s) => {
            const band = sessionBand(s, dateKey);
            if (!band) return null;
            const top = band.y0 * 100;
            const height = Math.max((band.y1 - band.y0) * 100, 1);
            const isNight = s.type === 'night';
            const color = isNight ? 'var(--cyan)' : 'var(--lightblue)';
            const range = `${formatClock(s.startTime)} – ${
              s.endTime ? formatClock(s.endTime) : '…'
            }`;
            const dur = formatDuration(sessionMinutes(s));
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelectSession?.(s)}
                style={{
                  position: 'absolute',
                  left: 6,
                  right: 6,
                  top: `${top}%`,
                  height: `${height}%`,
                  minHeight: 18,
                  background: color,
                  borderRadius: 6,
                  border: 'none',
                  cursor: onSelectSession ? 'pointer' : 'default',
                  color: 'var(--bg)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '0 8px',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  textAlign: 'left',
                }}
              >
                <span>{range}</span>
                <span style={{ opacity: 0.75, fontWeight: 500 }}>{dur}</span>
              </button>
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
      </div>
    </div>
  );
}

export default DayTimeline;
