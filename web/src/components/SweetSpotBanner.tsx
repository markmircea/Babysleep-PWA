import type { NapMode } from '../api/types';
import { useSweetSpot } from '../api/hooks';
import { useElapsed } from '../hooks/useElapsed';
import { formatClock, formatDuration } from '../lib/format';

interface SweetSpotBannerProps {
  babyId: number;
  napMode: NapMode;
}

/**
 * Branded "SweetSpot" card. In predict mode it shows the put-down + expected-asleep
 * times, a live "awake for / wake window" progress bar, a countdown, and the plain-
 * language reasons behind the prediction. Otherwise it reflects sleeping / loading /
 * error / no-data states. Type colors follow the theme: night = cyan, nap = lightblue,
 * with green reserved for "now / overdue".
 */
export default function SweetSpotBanner({ babyId, napMode }: SweetSpotBannerProps) {
  const { data, isLoading, isError, refetch } = useSweetSpot(babyId, napMode);

  const isPredict = data?.status === 'predict' && !!data.nextType && !!data.predictedTime;
  const isNight = data?.nextType === 'night';
  // Only surface the full error card when there's NO cached prediction to show;
  // a failed 15s background refetch shouldn't blow away a still-valid one.
  const showError = isError && !data;

  // Live "awake for" — only ticks in predict mode (basedOnWake present); the
  // 1s tick also keeps the countdown + progress bar current.
  const awakeMs = useElapsed(isPredict ? data!.basedOnWake ?? null : null);
  const awakeMin = Math.floor(awakeMs / 60000);
  const windowMin = data?.windowMinutes ?? 0;
  const pct = windowMin > 0 ? Math.max(0, Math.min(100, (awakeMin / windowMin) * 100)) : 0;

  const minsToSleep = isPredict
    ? Math.round((new Date(data!.predictedTime!).getTime() - Date.now()) / 60000)
    : 0;
  const due = isPredict && minsToSleep <= 0;

  const accent = showError
    ? 'var(--danger)'
    : isPredict
      ? due
        ? 'var(--green)'
        : isNight
          ? 'var(--cyan)'
          : 'var(--lightblue)'
      : data?.status === 'sleeping'
        ? 'var(--cyan)'
        : 'var(--muted)';

  return (
    <section
      className="card sweetspot-banner"
      aria-label="SweetSpot prediction"
      style={{
        borderLeft: `4px solid ${accent}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <h2 className="eyebrow sweetspot-label">SweetSpot</h2>

      {isLoading && !data ? (
        <span role="status" style={{ fontSize: 'var(--fs-md)', fontWeight: 700 }}>
          Finding the sweet spot…
        </span>
      ) : showError ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: 'var(--fs-md)', fontWeight: 700, color: 'var(--danger)' }}>
            SweetSpot unavailable
          </span>
          <button type="button" className="btn-ghost" onClick={() => refetch()}>
            Retry
          </button>
        </div>
      ) : isPredict ? (
        <>
          <div className="sweetspot-times">
            <TimeBlock
              caption={`${isNight ? '🌙 Bedtime' : '☀️ Nap'} · put down`}
              time={data!.predictedTime!}
            />
            {data!.asleepTime && <TimeBlock caption="asleep by" time={data!.asleepTime} muted />}
          </div>

          <span className="sweetspot-when muted">
            {relativeNote(minsToSleep)}
            {data!.settlingMinutes ? ` • usually settles in about ${data!.settlingMinutes} min` : ''}
          </span>

          {windowMin > 0 && (
            <>
              <div className="awake-row">
                <span>Awake {formatDuration(awakeMin)}</span>
                <span>window ~{formatDuration(windowMin)}</span>
              </div>
              <div
                className="awake-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={windowMin}
                aria-valuenow={Math.min(awakeMin, windowMin)}
                aria-label="Time awake within the wake window"
              >
                <div className="awake-bar-fill" style={{ width: `${pct}%`, background: accent }} />
              </div>
            </>
          )}

          {data!.factors && data!.factors.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 2 }}>
              {data!.factors.map((f, i) => (
                <span key={i} className="sweetspot-factor">
                  • {capitalizeFirst(f)}
                </span>
              ))}
            </div>
          )}
        </>
      ) : (
        <span style={{ fontSize: 'var(--fs-md)', fontWeight: 700 }}>
          {data?.message ||
            (data?.status === 'sleeping' ? 'Sleeping' : 'Log a few sleeps to unlock predictions')}
        </span>
      )}
    </section>
  );
}

function TimeBlock({ caption, time, muted }: { caption: string; time: string; muted?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <span className="eyebrow" style={{ letterSpacing: '0.04em' }}>
        {caption}
      </span>
      <span
        style={{
          fontSize: 'var(--fs-lead)',
          fontWeight: 800,
          color: muted ? 'var(--muted)' : 'var(--text)',
        }}
      >
        {formatClock(time)}
      </span>
    </div>
  );
}

/** "in 1h 20m" when future, "overdue" when past, "now" within a minute. */
function relativeNote(mins: number): string {
  if (mins <= -1) return 'overdue';
  if (mins <= 0) return 'now';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0) return `in ${h}h ${m}m`;
  return `in ${m}m`;
}

function capitalizeFirst(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
