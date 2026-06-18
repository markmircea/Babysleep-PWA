import { DateTime } from 'luxon';

/** Whole months elapsed since dob (YYYY-MM-DD), floored, never negative. */
export function ageInMonths(dob: string, now: DateTime = DateTime.utc()): number {
  const d = DateTime.fromISO(dob, { zone: 'utc' });
  if (!d.isValid) return 0;
  return Math.max(0, Math.floor(now.diff(d, 'months').months));
}

/** Fractional months elapsed since dob (YYYY-MM-DD), never negative. Used for
 *  age-based calculations so they drift smoothly with age instead of snapping
 *  at whole-month bracket boundaries. */
export function ageInMonthsExact(dob: string, now: DateTime = DateTime.utc()): number {
  const d = DateTime.fromISO(dob, { zone: 'utc' });
  if (!d.isValid) return 0;
  return Math.max(0, now.diff(d, 'months').months);
}

/** Local hour [0-23] of an ISO-UTC instant, in the given IANA timezone. */
export function localHour(iso: string, tz: string): number {
  return DateTime.fromISO(iso, { zone: 'utc' }).setZone(tz).hour;
}

/** ISO-8601 UTC -> MySQL DATETIME string ('YYYY-MM-DD HH:MM:SS', UTC). */
export function isoToSql(iso: string): string {
  return DateTime.fromISO(iso, { setZone: true }).toUTC().toFormat('yyyy-LL-dd HH:mm:ss');
}

/** MySQL DATETIME string (assumed UTC) -> ISO-8601 UTC. */
export function sqlToIso(sql: string): string {
  return DateTime.fromSQL(sql, { zone: 'utc' }).toUTC().toISO() as string;
}

export function nowSql(): string {
  return DateTime.utc().toFormat('yyyy-LL-dd HH:mm:ss');
}

export function nowIso(): string {
  return DateTime.utc().toISO() as string;
}
