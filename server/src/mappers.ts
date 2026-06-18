import { DateTime } from 'luxon';
import { Baby, BabySettings, DEFAULT_SETTINGS, NapMode, Session } from './types';
import { ageInMonths, ageInMonthsExact, sqlToIso } from './lib/time';
import { ageTargetFor } from './lib/ageTargets';

function parseJson(value: any): any {
  if (value == null) return null;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** Map a `babies` row (mysql2, dateStrings:true) to the API Baby shape. */
export function rowToBaby(row: any): Baby {
  const dob =
    typeof row.dob === 'string'
      ? row.dob
      : (DateTime.fromJSDate(row.dob).toISODate() as string);

  const ww = parseJson(row.ww_overrides);
  const storedSettings = parseJson(row.settings) ?? {};
  const settings: BabySettings = { ...DEFAULT_SETTINGS, ...storedSettings };

  const ageExact = ageInMonthsExact(dob);
  const tgt = ageTargetFor(ageExact);

  return {
    id: row.id,
    name: row.name,
    dob,
    timezone: row.timezone,
    napMode: String(row.nap_mode) as NapMode,
    wwOverrides: ww,
    eveningThresholdHour: Number(row.evening_threshold_hour),
    settings,
    ageMonths: ageInMonths(dob),
    ageMonthsExact: ageExact,
    recommendedSleep: {
      totalMin: tgt.totalMin,
      nightMin: Math.max(0, tgt.totalMin - tgt.dayNapMin),
      dayNapMin: tgt.dayNapMin,
      naps: tgt.naps,
    },
  };
}

/** Map a `sleep_sessions` row (dateStrings:true) to the API Session shape. */
export function rowToSession(row: any): Session {
  const startTime = sqlToIso(row.start_time);
  const endTime = row.end_time ? sqlToIso(row.end_time) : null;
  const durationMinutes = endTime
    ? Math.round(
        DateTime.fromISO(endTime).diff(DateTime.fromISO(startTime), 'minutes').minutes,
      )
    : null;

  return {
    id: row.id,
    babyId: row.baby_id,
    startTime,
    endTime,
    type: row.type,
    durationMinutes,
    createdBy: row.source_device ?? null,
  };
}
