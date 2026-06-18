import { useEffect, useMemo, useState } from 'react';
import type { NapMode, Session } from '../api/types';
import { getBabyId } from '../api/client';
import { useBaby, useUpdateBaby, useTodaySessions } from '../api/hooks';
import { formatDuration } from '../lib/format';
import SweetSpotBanner from '../components/SweetSpotBanner';
import NapModeToggle from '../components/NapModeToggle';
import SleepTimerCircle from '../components/SleepTimerCircle';

interface TodayTotals {
  napMin: number;
  napCount: number;
  nightMin: number;
  hasActive: boolean;
}

export default function Home() {
  // App.tsx only renders Home once a babyId is stored, so this is non-null.
  const babyId = getBabyId() as number;

  const { data: baby } = useBaby(babyId);
  const updateBaby = useUpdateBaby(babyId);
  const { data: sessions } = useTodaySessions(babyId);

  // Nap mode is local UI state seeded from the baby; changing it also persists.
  const [napMode, setNapMode] = useState<NapMode>('3');
  useEffect(() => {
    if (baby) setNapMode(baby.napMode);
  }, [baby?.napMode]);

  const onChangeNapMode = (next: NapMode) => {
    const prev = napMode;
    setNapMode(next); // optimistic
    // No rollback lives in the mutation itself, so revert here on failure —
    // otherwise the toggle (and the SweetSpot prediction it drives) would stay
    // on a value the server never saved.
    updateBaby.mutate({ napMode: next }, { onError: () => setNapMode(prev) });
  };

  const totals = useMemo(() => splitToday(sessions), [sessions]);
  const rec = baby?.recommendedSleep;

  return (
    <>
      <header className="home-header">
        <h1 className="home-name">
          {baby?.name ?? <span className="home-name--skeleton skeleton">&nbsp;</span>}
        </h1>
      </header>

      {/* SweetSpot prediction first, then the primary start/stop action below it. */}
      <SweetSpotBanner babyId={babyId} napMode={napMode} />

      <SleepTimerCircle babyId={babyId} />

      <section className="nap-mode" aria-label="Nap schedule">
        <NapModeToggle
          value={napMode}
          onChange={onChangeNapMode}
          disabled={updateBaby.isPending}
        />
        <p className="nap-mode-caption muted">
          Schedule basis — switch when she drops or adds a nap.
        </p>
        {updateBaby.isError && (
          <p className="error" role="alert">
            Couldn’t save — tap the schedule again to retry.
          </p>
        )}
      </section>

      <section className="card home-stats" aria-label="Sleep today">
        <h2 className="eyebrow">
          Sleep today{totals?.hasActive ? ' · sleeping now' : ''}
        </h2>
        {totals == null ? (
          <div className="stat-row">
            <StatPillSkeleton label="Night" />
            <StatPillSkeleton label="Naps" />
          </div>
        ) : (
          <div className="stat-row">
            <div className="stat-pill">
              <span className="stat-pill-value" style={{ color: 'var(--cyan)' }}>
                {totals.nightMin > 0 ? formatDuration(totals.nightMin) : '—'}
              </span>
              <span className="eyebrow">Night</span>
              {rec && <span className="stat-pill-rec">of ~{fmtRec(rec.nightMin)}</span>}
            </div>
            <div className="stat-pill">
              <span className="stat-pill-value" style={{ color: 'var(--lightblue)' }}>
                {totals.napMin > 0 ? formatDuration(totals.napMin) : '—'}
              </span>
              <span className="eyebrow">Naps · {totals.napCount}</span>
              {rec && <span className="stat-pill-rec">of ~{fmtRec(rec.dayNapMin)}</span>}
            </div>
          </div>
        )}
        {rec && (
          <p className="stat-rec-total muted">
            Recommended for her age: ~{fmtRec(rec.totalMin)}/day
          </p>
        )}
      </section>
    </>
  );
}

/** Like formatDuration but drops a trailing "0m" — recommendations are often
 *  round hours ("14h", "3h"), where "14h 0m" reads awkwardly. */
function fmtRec(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

function StatPillSkeleton({ label }: { label: string }) {
  return (
    <div className="stat-pill">
      <span className="stat-pill-value skeleton" aria-hidden="true" style={{ width: '3.5rem' }}>
        &nbsp;
      </span>
      <span className="eyebrow">{label}</span>
    </div>
  );
}

/** Split today's COMPLETED sessions by type (naps with a count, night). Returns
 *  null while sessions are still loading; flags an in-progress sleep separately
 *  since it has no duration yet. */
function splitToday(sessions: Session[] | undefined): TodayTotals | null {
  if (sessions === undefined) return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const startMs = start.getTime();

  let napMin = 0;
  let napCount = 0;
  let nightMin = 0;
  let hasActive = false;

  for (const s of sessions) {
    if (s.endTime == null) {
      hasActive = true;
      continue;
    }
    if (s.durationMinutes == null) continue;
    // Count anything that TOUCHES today so last night's sleep (which started
    // yesterday evening but ended this morning) shows under "Night" rather than
    // reading "—" until tonight.
    const startsToday = new Date(s.startTime).getTime() >= startMs;
    const endsToday = new Date(s.endTime).getTime() >= startMs;
    if (!startsToday && !endsToday) continue;
    if (s.type === 'night') nightMin += s.durationMinutes;
    else {
      napMin += s.durationMinutes;
      napCount += 1;
    }
  }
  return { napMin, napCount, nightMin, hasActive };
}
