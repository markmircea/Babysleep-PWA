// Offline support: persisted React Query cache + sleep mutations that queue when
// offline (optimistic UI) and auto-resume on reconnect (and survive reload).
import { useEffect, useState } from 'react';
import { QueryClient, onlineManager, useMutationState } from '@tanstack/react-query';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { apiFetch } from '../api/client';
import type { Session, SleepType } from '../api/types';

export const persister = createSyncStoragePersister({
  storage: window.localStorage,
  key: 'bs_rq_cache',
  throttleTime: 1000,
});

// Variables include babyId so paused/persisted mutations can replay after reload.
export type StartVars = { babyId: number; type?: SleepType; startTime?: string };
export type StopVars = { babyId: number; id: number; endTime?: string };
export type AddVars = { babyId: number; startTime: string; endTime: string; type?: SleepType | 'auto' };
export type UpdateVars = { babyId: number; id: number; startTime?: string; endTime?: string | null; type?: SleepType };
export type DeleteVars = { babyId: number; id: number };

export const SLEEP_KEYS = {
  start: ['sleep', 'start'] as const,
  stop: ['sleep', 'stop'] as const,
  add: ['sleep', 'add'] as const,
  update: ['sleep', 'update'] as const,
  remove: ['sleep', 'remove'] as const,
};

function invalidate(qc: QueryClient, babyId: number) {
  qc.invalidateQueries({ queryKey: ['activeSession', babyId] });
  qc.invalidateQueries({ queryKey: ['todaySessions', babyId] });
  qc.invalidateQueries({ queryKey: ['sweetSpot', babyId] });
  qc.invalidateQueries({ queryKey: ['sessionsRange', babyId] });
}

/** Register the sleep mutation fns + optimistic handlers on the (persisted)
 *  client so queued mutations have a fn to run when they resume after reload. */
export function registerSleepMutationDefaults(qc: QueryClient) {
  qc.setMutationDefaults(SLEEP_KEYS.start, {
    mutationFn: (v: StartVars) =>
      apiFetch('/api/sleep/start', { method: 'POST', body: { babyId: v.babyId, type: v.type, startTime: v.startTime } }),
    onMutate: async (v: StartVars) => {
      await qc.cancelQueries({ queryKey: ['activeSession', v.babyId] });
      const prev = qc.getQueryData(['activeSession', v.babyId]);
      const optimistic: Session = {
        id: -1,
        babyId: v.babyId,
        startTime: v.startTime ?? new Date().toISOString(),
        endTime: null,
        type: v.type === 'night' ? 'night' : 'nap',
        durationMinutes: null,
        createdBy: 'you',
      };
      qc.setQueryData(['activeSession', v.babyId], { active: optimistic });
      return { prev, babyId: v.babyId };
    },
    onError: (_e, _v, ctx: any) => ctx && qc.setQueryData(['activeSession', ctx.babyId], ctx.prev),
    onSettled: (_d, _e, v: StartVars) => invalidate(qc, v.babyId),
  });

  qc.setMutationDefaults(SLEEP_KEYS.stop, {
    mutationFn: (v: StopVars) =>
      apiFetch(`/api/sleep/${v.id}/stop`, { method: 'POST', body: { endTime: v.endTime } }),
    onMutate: async (v: StopVars) => {
      await qc.cancelQueries({ queryKey: ['activeSession', v.babyId] });
      const prev = qc.getQueryData(['activeSession', v.babyId]);
      qc.setQueryData(['activeSession', v.babyId], { active: null });
      return { prev, babyId: v.babyId };
    },
    onError: (_e, _v, ctx: any) => ctx && qc.setQueryData(['activeSession', ctx.babyId], ctx.prev),
    onSettled: (_d, _e, v: StopVars) => invalidate(qc, v.babyId),
  });

  qc.setMutationDefaults(SLEEP_KEYS.add, {
    mutationFn: (v: AddVars) =>
      apiFetch('/api/sleep/manual', { method: 'POST', body: { babyId: v.babyId, startTime: v.startTime, endTime: v.endTime, type: v.type } }),
    onSettled: (_d, _e, v: AddVars) => invalidate(qc, v.babyId),
  });

  qc.setMutationDefaults(SLEEP_KEYS.update, {
    mutationFn: (v: UpdateVars) =>
      apiFetch(`/api/sleep/${v.id}`, { method: 'PATCH', body: { startTime: v.startTime, endTime: v.endTime, type: v.type } }),
    onSettled: (_d, _e, v: UpdateVars) => invalidate(qc, v.babyId),
  });

  qc.setMutationDefaults(SLEEP_KEYS.remove, {
    mutationFn: (v: DeleteVars) => apiFetch(`/api/sleep/${v.id}`, { method: 'DELETE' }),
    onSettled: (_d, _e, v: DeleteVars) => invalidate(qc, v.babyId),
  });
}

/** Live online/offline status. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => onlineManager.isOnline());
  useEffect(() => onlineManager.subscribe(() => setOnline(onlineManager.isOnline())), []);
  return online;
}

/** Count of sleep mutations currently paused (queued while offline). */
export function usePendingSyncCount(): number {
  const paused = useMutationState({
    filters: { mutationKey: ['sleep'] },
    select: (m) => m.state.isPaused,
  });
  return paused.filter(Boolean).length;
}
