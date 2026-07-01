// TanStack Query (v5) hooks for the BabySleep API.

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import { apiFetch, setToken, setBabyId, setFamilyCode } from './client';
import type { Baby, Session, SweetSpot, NapMode } from './types';
import {
  SLEEP_KEYS,
  type StartVars,
  type StopVars,
  type AddVars,
  type UpdateVars,
  type DeleteVars,
} from '../lib/offline';

// --- query keys ---
export const queryKeys = {
  baby: (babyId: number) => ['baby', babyId] as const,
  activeSession: (babyId: number) => ['activeSession', babyId] as const,
  todaySessions: (babyId: number) => ['todaySessions', babyId] as const,
  sweetSpot: (babyId: number, napMode: NapMode) =>
    ['sweetSpot', babyId, napMode] as const,
};

// --- response payload shapes (from CONTRACT) ---
export interface CreateFamilyInput {
  familyName?: string;
  babyName: string;
  dob: string;
  timezone: string;
  napMode: NapMode;
}
export interface CreateFamilyResult {
  token: string;
  familyCode: string;
  baby: Baby;
}

export interface JoinFamilyInput {
  familyCode: string;
  deviceLabel?: string;
}
export interface JoinFamilyResult {
  token: string;
  family: { id: number; name: string };
  babies: Baby[];
}

export type UpdateBabyInput = Partial<{
  name: string;
  dob: string;
  timezone: string;
  napMode: NapMode;
  wwOverrides: Baby['wwOverrides'];
  settings: Partial<Baby['settings']>;
}>;

// --- mutations: family ---
export function useCreateFamily() {
  return useMutation<CreateFamilyResult, Error, CreateFamilyInput>({
    mutationFn: (input) =>
      apiFetch<CreateFamilyResult>('/api/family', {
        method: 'POST',
        body: input,
        auth: false,
      }),
    onSuccess: (data) => {
      setToken(data.token);
      setBabyId(data.baby.id);
      setFamilyCode(data.familyCode);
    },
  });
}

export function useJoinFamily() {
  return useMutation<JoinFamilyResult, Error, JoinFamilyInput>({
    mutationFn: (input) =>
      apiFetch<JoinFamilyResult>('/api/family/join', {
        method: 'POST',
        body: input,
        auth: false,
      }),
    onSuccess: (data, input) => {
      setToken(data.token);
      if (data.babies.length > 0) setBabyId(data.babies[0].id);
      setFamilyCode(input.familyCode.trim().toUpperCase());
    },
  });
}

/** Permanently delete the caller's family and all its data (account deletion). */
export function useDeleteFamily() {
  return useMutation<{ ok: boolean }, Error, void>({
    mutationFn: () => apiFetch<{ ok: boolean }>('/api/family', { method: 'DELETE' }),
  });
}

// --- queries: baby ---
export function useBaby(babyId: number) {
  return useQuery<Baby>({
    queryKey: queryKeys.baby(babyId),
    queryFn: () => apiFetch<Baby>(`/api/baby/${babyId}`),
    enabled: Number.isFinite(babyId) && babyId > 0,
  });
}

export function useUpdateBaby(babyId: number) {
  const qc = useQueryClient();
  return useMutation<Baby, Error, UpdateBabyInput>({
    mutationFn: (input) =>
      apiFetch<Baby>(`/api/baby/${babyId}`, { method: 'PUT', body: input }),
    onSuccess: (baby) => {
      qc.setQueryData(queryKeys.baby(babyId), baby);
      qc.invalidateQueries({ queryKey: queryKeys.baby(babyId) });
      qc.invalidateQueries({ queryKey: ['sweetSpot', babyId] });
      qc.invalidateQueries({ queryKey: ['sessionsRange', babyId] });
    },
  });
}

// --- device (this caregiver's name, used as "by X" on logged sleeps) ---
export function useDeviceName() {
  return useQuery<{ name: string | null }>({
    queryKey: ['deviceName'],
    queryFn: () => apiFetch<{ name: string | null }>('/api/device'),
  });
}

export function useUpdateDeviceName() {
  const qc = useQueryClient();
  return useMutation<{ ok: boolean; name: string | null }, Error, { name: string }>({
    mutationFn: (input) =>
      apiFetch<{ ok: boolean; name: string | null }>('/api/device', { method: 'PUT', body: input }),
    onSuccess: (d) => qc.setQueryData(['deviceName'], { name: d.name }),
  });
}

// --- queries: sleep ---
export function useActiveSession(babyId: number) {
  return useQuery<{ active: Session | null }>({
    queryKey: queryKeys.activeSession(babyId),
    queryFn: () =>
      apiFetch<{ active: Session | null }>(
        `/api/sleep/active?babyId=${babyId}`,
      ),
    enabled: Number.isFinite(babyId) && babyId > 0,
    refetchInterval: 15000,
  });
}

export function useTodaySessions(babyId: number) {
  return useQuery<Session[]>({
    queryKey: queryKeys.todaySessions(babyId),
    queryFn: async () => {
      const res = await apiFetch<{ sessions: Session[] }>(
        `/api/sleep?babyId=${babyId}`,
      );
      return res.sessions;
    },
    enabled: Number.isFinite(babyId) && babyId > 0,
  });
}

export function useSweetSpot(babyId: number, napMode: NapMode) {
  return useQuery<SweetSpot>({
    queryKey: queryKeys.sweetSpot(babyId, napMode),
    queryFn: () =>
      apiFetch<SweetSpot>(
        `/api/sweetspot?babyId=${babyId}&napMode=${napMode}`,
      ),
    enabled: Number.isFinite(babyId) && babyId > 0,
    refetchInterval: 15000,
  });
}

// --- mutations: sleep ---
// Offline-aware: the mutation fns + optimistic updates + invalidations live in
// lib/offline (registerSleepMutationDefaults), keyed by mutationKey, so queued
// mutations can resume after a reload. These hooks just bind babyId into the
// variables and keep the babyId-less call signature components already use.

function babyBound<V extends { babyId: number }, D>(m: UseMutationResult<D, Error, V>, babyId: number) {
  return {
    ...m,
    mutate: (vars: Omit<V, 'babyId'>, options?: Parameters<typeof m.mutate>[1]) =>
      m.mutate({ ...vars, babyId } as V, options),
    mutateAsync: (vars: Omit<V, 'babyId'>, options?: Parameters<typeof m.mutateAsync>[1]) =>
      m.mutateAsync({ ...vars, babyId } as V, options),
  };
}

export function useStartSleep(babyId: number) {
  return babyBound(useMutation<unknown, Error, StartVars>({ mutationKey: SLEEP_KEYS.start }), babyId);
}

export function useStopSleep(babyId: number) {
  return babyBound(useMutation<unknown, Error, StopVars>({ mutationKey: SLEEP_KEYS.stop }), babyId);
}

export function useAddSleep(babyId: number) {
  return babyBound(useMutation<unknown, Error, AddVars>({ mutationKey: SLEEP_KEYS.add }), babyId);
}

export function useUpdateSleep(babyId: number) {
  return babyBound(useMutation<unknown, Error, UpdateVars>({ mutationKey: SLEEP_KEYS.update }), babyId);
}

export function useDeleteSleep(babyId: number) {
  return babyBound(useMutation<unknown, Error, DeleteVars>({ mutationKey: SLEEP_KEYS.remove }), babyId);
}

/** Sessions over an explicit [fromIso, toIso] range — for the Reports views. */
export function useSessionsRange(babyId: number, fromIso: string, toIso: string) {
  return useQuery<Session[]>({
    queryKey: ['sessionsRange', babyId, fromIso, toIso],
    queryFn: async () => {
      const res = await apiFetch<{ sessions: Session[] }>(
        `/api/sleep?babyId=${babyId}&from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
      );
      return res.sessions;
    },
    enabled: Number.isFinite(babyId) && babyId > 0 && !!fromIso && !!toIso,
  });
}
