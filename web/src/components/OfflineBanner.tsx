import { useOnline, usePendingSyncCount } from '../lib/offline';

/** Small status pill: shown only when offline or while queued changes sync. */
export default function OfflineBanner() {
  const online = useOnline();
  const pending = usePendingSyncCount();

  if (online && pending === 0) return null;

  const offline = !online;
  const plural = pending === 1 ? '' : 's';
  const text = offline
    ? pending > 0
      ? `Offline · ${pending} change${plural} will sync when reconnected`
      : 'Offline · changes will sync when reconnected'
    : `Syncing ${pending} change${plural}…`;

  return (
    <div
      role="status"
      style={{
        background: offline ? 'var(--danger)' : 'var(--cyan)',
        color: 'var(--bg)',
        borderRadius: 'var(--radius)',
        padding: '10px 14px',
        fontSize: '0.85rem',
        fontWeight: 700,
        textAlign: 'center',
      }}
    >
      {text}
    </div>
  );
}
