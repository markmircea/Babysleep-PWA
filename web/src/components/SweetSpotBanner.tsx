import type { NapMode } from '../api/types';
import { useSweetSpot } from '../api/hooks';
import { formatClock } from '../lib/format';

interface SweetSpotBannerProps {
  babyId: number;
  napMode: NapMode;
}

/**
 * Branded "SweetSpot" pill. In predict mode it shows BOTH the put-down time and
 * the expected-asleep time side by side, plus the next-sleep type, countdown,
 * and a short "why" note. Otherwise reflects the sleeping / no-data state.
 */
export default function SweetSpotBanner({ babyId, napMode }: SweetSpotBannerProps) {
  const { data, isLoading, isError } = useSweetSpot(babyId, napMode);

  const isPredict = data?.status === 'predict' && !!data.nextType && !!data.predictedTime;
  const isNight = data?.nextType === 'night';
  const accent = isPredict
    ? isNight
      ? 'var(--lightblue)'
      : 'var(--green)'
    : data?.status === 'sleeping'
      ? 'var(--cyan)'
      : 'var(--muted)';

  return (
    <div
      className="card sweetspot-banner"
      style={{
        background: 'var(--card)',
        borderLeft: `4px solid ${accent}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <span
        style={{
          fontSize: '0.72rem',
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: accent,
        }}
      >
        SweetSpot
      </span>

      {isLoading || !data ? (
        <span style={{ fontSize: '1.1rem', fontWeight: 700 }}>
          {isError ? 'SweetSpot unavailable' : 'Finding the sweet spot…'}
        </span>
      ) : isPredict ? (
        <>
          <div style={{ display: 'flex', gap: 20 }}>
            <TimeBlock caption={`${isNight ? 'Bedtime' : 'Nap'} · put down`} time={data.predictedTime!} />
            {data.asleepTime && <TimeBlock caption="asleep by" time={data.asleepTime} muted />}
          </div>
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            {relativeNote(data.predictedTime!)}
            {data.settlingMinutes ? ` • settles in ~${data.settlingMinutes}m` : ''}
          </span>
          {data.factors && data.factors.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 2 }}>
              {data.factors.map((f, i) => (
                <span key={i} className="muted" style={{ fontSize: '0.78rem' }}>
                  • {capitalizeFirst(f)}
                </span>
              ))}
            </div>
          ) : data.note ? (
            <span className="muted" style={{ fontSize: '0.8rem' }}>
              {capitalizeFirst(data.note)}
            </span>
          ) : null}
        </>
      ) : (
        <span style={{ fontSize: '1.1rem', fontWeight: 700 }}>
          {data.message || (data.status === 'sleeping' ? 'Sleeping' : 'Log a few sleeps to unlock predictions')}
        </span>
      )}
    </div>
  );
}

function TimeBlock({ caption, time, muted }: { caption: string; time: string; muted?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <span className="muted" style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {caption}
      </span>
      <span style={{ fontSize: '1.5rem', fontWeight: 800, color: muted ? 'var(--muted)' : 'var(--text)' }}>
        {formatClock(time)}
      </span>
    </div>
  );
}

/** "in 1h 20m" when future, "overdue" when past, "now" within a minute. */
function relativeNote(predictedIso: string): string {
  const diffMs = new Date(predictedIso).getTime() - Date.now();
  const mins = Math.round(diffMs / 60000);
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
