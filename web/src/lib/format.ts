// Display formatting helpers. All datetime inputs are ISO-8601 UTC strings;
// output is rendered in the user's local timezone.

/** Local clock time, e.g. "9:15 AM". */
export function formatClock(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Duration from whole minutes, e.g. "10h 16m" or "45m". */
export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** Elapsed wall-clock from ms, e.g. "00:04:01" (MM:SS), "1:02:03" once past 1h. */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) {
    return `${h}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

/** Relative time vs now, e.g. "2h 11m ago" / "just now" / "in 5m". */
export function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const diffMs = now - then;
  const future = diffMs < 0;
  const totalMinutes = Math.round(Math.abs(diffMs) / 60000);

  if (totalMinutes < 1) return 'just now';

  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  let label: string;
  if (h > 0) {
    label = m > 0 ? `${h}h ${m}m` : `${h}h`;
  } else {
    label = `${m}m`;
  }
  return future ? `in ${label}` : `${label} ago`;
}

/** ISO-8601 UTC → "YYYY-MM-DDTHH:mm" in LOCAL time, for `<input type="datetime-local">`. */
export function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/** "YYYY-MM-DDTHH:mm" local (from datetime-local input) → ISO-8601 UTC. */
export function fromLocalInputValue(local: string): string {
  return new Date(local).toISOString();
}
