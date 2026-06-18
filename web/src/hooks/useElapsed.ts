import { useEffect, useState } from 'react';

/**
 * Returns the number of milliseconds elapsed since `startIso`, ticking every
 * second while mounted. Returns 0 when `startIso` is null.
 */
export function useElapsed(startIso: string | null): number {
  const startMs = startIso ? new Date(startIso).getTime() : null;

  const [elapsed, setElapsed] = useState<number>(() =>
    startMs == null ? 0 : Math.max(0, Date.now() - startMs)
  );

  useEffect(() => {
    if (startMs == null) {
      setElapsed(0);
      return;
    }

    // Update immediately so we don't show a stale value for up to a second.
    setElapsed(Math.max(0, Date.now() - startMs));

    const id = setInterval(() => {
      setElapsed(Math.max(0, Date.now() - startMs));
    }, 1000);

    return () => clearInterval(id);
  }, [startMs]);

  return elapsed;
}

export default useElapsed;
