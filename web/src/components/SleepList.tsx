import type { Session } from '../api/types';
import type { DayGroup } from '../lib/reports';
import { sessionMinutes } from '../lib/reports';
import { formatClock, formatDuration } from '../lib/format';

interface SleepListProps {
  groups: DayGroup[];
  onEdit: (s: Session) => void;
}

/** Friendly "who logged it" label. */
function who(createdBy: string | null): string {
  if (!createdBy) return 'someone';
  if (createdBy === 'import') return 'imported';
  return createdBy;
}

/**
 * Scrollable history list: newest day first. Each day is a header (label +
 * day total) followed by tappable session rows that open the edit sheet.
 */
export default function SleepList({ groups, onEdit }: SleepListProps) {
  if (groups.length === 0) {
    return <p className="muted">No sleeps in this range</p>;
  }

  // groups arrive ascending by date — render newest day first.
  const ordered = [...groups].reverse();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {ordered.map((group) => (
        <div key={group.date} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="list-day-header">
            <span>{group.label}</span>
            <span>{formatDuration(group.totalMinutes)}</span>
          </div>
          {group.sessions.map((s) => {
            const isNight = s.type === 'night';
            const accent = isNight ? 'var(--cyan)' : 'var(--lightblue)';
            const range = `${formatClock(s.startTime)} – ${s.endTime ? formatClock(s.endTime) : '…'}`;
            return (
              <button
                key={s.id}
                type="button"
                className="list-row"
                style={{ borderLeftColor: accent }}
                onClick={() => onEdit(s)}
              >
                <span aria-hidden="true" style={{ color: accent }}>
                  {isNight ? '🌙' : '💤'}
                </span>
                <span style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                  <span>{range}</span>
                  <span className="muted" style={{ fontSize: '0.72rem' }}>by {who(s.createdBy)}</span>
                </span>
                <span className="muted">{formatDuration(sessionMinutes(s))}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
