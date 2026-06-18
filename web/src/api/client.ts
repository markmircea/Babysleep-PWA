// API client: base URL, localStorage helpers, ApiError, apiFetch.

// API base. Defaults to the app's deploy base (e.g. "/sleep") so calls go to
// /sleep/api/... same-origin; set VITE_API_URL only for a cross-origin API.
export const API_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.BASE_URL ||
  '/'
).replace(/\/+$/, '');

// --- localStorage keys ---
const TOKEN_KEY = 'bs_token';
const BABY_ID_KEY = 'bs_baby_id';
const FAMILY_CODE_KEY = 'bs_family_code';

// --- token ---
export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}
export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

// --- babyId ---
export function getBabyId(): number | null {
  const raw = localStorage.getItem(BABY_ID_KEY);
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
export function setBabyId(id: number): void {
  localStorage.setItem(BABY_ID_KEY, String(id));
}

// --- familyCode ---
export function getFamilyCode(): string | null {
  return localStorage.getItem(FAMILY_CODE_KEY);
}
export function setFamilyCode(code: string): void {
  localStorage.setItem(FAMILY_CODE_KEY, code);
}

// --- errors ---
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface ApiFetchOpts {
  method?: string;
  body?: unknown;
  auth?: boolean;
}

export async function apiFetch<T>(path: string, opts: ApiFetchOpts = {}): Promise<T> {
  const { method = 'GET', body, auth = true } = opts;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // Parse JSON body if present (tolerate empty bodies).
  let data: any = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && (data.error || data.message)) ||
      res.statusText ||
      'request_failed';
    throw new ApiError(res.status, String(message));
  }

  return data as T;
}
