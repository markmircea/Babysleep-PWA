import { useEffect, useState } from 'react';
import { isPushSupported, isSubscribed, enablePush, disablePush } from '../lib/push';
import { apiFetch } from '../api/client';

/** Settings card: opt in/out of SweetSpot push notifications for this device. */
export default function NotificationsCard({ babyId }: { babyId: number }) {
  const supported = isPushSupported();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  async function sendTest() {
    setTestMsg('Sending…');
    try {
      const r = await apiFetch<{ sent: number; total: number }>('/api/push/test', { method: 'POST' });
      setTestMsg(
        r.sent > 0
          ? `Sent to ${r.sent} device${r.sent === 1 ? '' : 's'} — check your phone.`
          : 'No subscribed devices found. Turn it on first.',
      );
    } catch (e) {
      setTestMsg(e instanceof Error ? e.message : 'Failed to send.');
    }
  }

  useEffect(() => {
    isSubscribed().then(setOn).catch(() => setOn(false));
  }, []);

  async function toggle() {
    setError(null);
    setBusy(true);
    try {
      if (on) {
        await disablePush();
        setOn(false);
      } else {
        await enablePush(babyId, 15);
        setOn(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2 className="set-section">SweetSpot notifications</h2>
      {!supported ? (
        <p className="muted" style={{ fontSize: '0.9rem' }}>
          This browser doesn’t support push notifications. On iPhone, add the app to your Home
          Screen first, then re-open it here.
        </p>
      ) : (
        <>
          <p className="muted" style={{ fontSize: '0.9rem', marginBottom: 12 }}>
            A heads-up 15 minutes before each nap/bedtime, and again at the SweetSpot time. Turn
            this on for each device that should get alerts.
          </p>
          <button
            type="button"
            className={on ? 'btn-danger btn-block' : 'btn-primary btn-block'}
            onClick={toggle}
            disabled={busy}
          >
            {busy ? 'Working…' : on ? 'Turn off notifications' : 'Turn on notifications'}
          </button>
          {on && (
            <button
              type="button"
              className="btn-ghost btn-block"
              onClick={sendTest}
              style={{ marginTop: 8 }}
            >
              Send test notification
            </button>
          )}
          {error && <div className="error">{error}</div>}
          {testMsg && (
            <p className="muted" style={{ fontSize: '0.85rem', marginTop: 8 }}>
              {testMsg}
            </p>
          )}
        </>
      )}
    </div>
  );
}
