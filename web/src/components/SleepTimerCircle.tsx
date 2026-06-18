import { useState } from 'react';
import type { Session } from '../api/types';
import {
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

export function SleepTimerCircle({ babyId }: SleepTimerCircleProps) {
  const [sheet, setSheet] = useState<SheetState>(null);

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

  return (
    <div className="bs-timer card">
      {active ? (
        <>
          <button
            type="button"
            className="bs-edit-chip"
            onClick={() => setSheet({ mode: 'edit', session: active })}
            disabled={active.id < 0}
          >
            <span aria-hidden="true">🕐</span>
            Fell asleep {formatClock(active.startTime)}
            <span className="bs-edit-chip-hint">adjust ✎</span>
          </button>

          <div className="bs-timer-time">{formatElapsed(elapsed)}</div>
          <div className="bs-timer-units">HOURS · MIN · SEC</div>

          <button
            type="button"
            className="bs-timer-circle running"
            onClick={() => stop.mutate({ id: active.id })}
            disabled={stop.isPending || active.id < 0}
          >
            <span aria-hidden="true">■</span>
            <span>STOP</span>
          </button>

          <div className="bs-timer-units">
            {active.id < 0
              ? 'Saving…'
              : active.type === 'night'
                ? 'Night sleep'
                : 'Nap'}
          </div>
        </>
      ) : (
        <>
          <div className="bs-timer-time muted">0:00:00</div>
          <div className="bs-timer-units">HOURS · MIN · SEC</div>

          <button
            type="button"
            className="bs-timer-circle"
            onClick={() => start.mutate({})}
            disabled={start.isPending}
          >
            <span aria-hidden="true">►</span>
            <span>START</span>
          </button>

          {lastEnded ? (
            <button
              type="button"
              className="bs-edit-chip"
              onClick={() => setSheet({ mode: 'edit', session: lastEnded })}
            >
              <span aria-hidden="true">🌙</span>
              {formatRelative(lastEnded.endTime as string)} • last{' '}
              {formatDuration(lastEnded.durationMinutes ?? 0)}
              <span className="bs-edit-chip-hint">edit ✎</span>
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
