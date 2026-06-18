import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { NapMode, Session } from '../api/types';
import { getBabyId } from '../api/client';
import { useBaby, useUpdateBaby, useTodaySessions } from '../api/hooks';
import { formatDuration } from '../lib/format';
import SweetSpotBanner from '../components/SweetSpotBanner';
import NapModeToggle from '../components/NapModeToggle';
import SleepTimerCircle from '../components/SleepTimerCircle';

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
    setNapMode(next);
    updateBaby.mutate({ napMode: next });
  };

  const todayMinutes = sumToday(sessions);

  return (
    <>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <h1 style={{ fontSize: '1.5rem' }}>{baby?.name ?? 'BabySleep'}</h1>
        <Link
          to="/settings"
          aria-label="Settings"
          title="Settings"
          style={{ fontSize: '1.5rem', lineHeight: 1, color: 'var(--muted)' }}
        >
          ⚙︎
        </Link>
      </header>

      <SweetSpotBanner babyId={babyId} napMode={napMode} />

      <NapModeToggle value={napMode} onChange={onChangeNapMode} disabled={updateBaby.isPending} />

      <SleepTimerCircle babyId={babyId} />

      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span className="muted">Sleep today</span>
        <span style={{ fontWeight: 700, fontSize: '1.1rem' }}>
          {todayMinutes > 0 ? formatDuration(todayMinutes) : '—'}
        </span>
      </div>
    </>
  );
}

/** Sum durationMinutes of sessions that started today (local time). */
function sumToday(sessions: Session[] | undefined): number {
  if (!sessions || sessions.length === 0) return 0;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const startMs = start.getTime();

  return sessions.reduce((total, s) => {
    if (s.durationMinutes == null) return total;
    if (new Date(s.startTime).getTime() < startMs) return total;
    return total + s.durationMinutes;
  }, 0);
}
