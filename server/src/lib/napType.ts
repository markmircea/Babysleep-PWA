import { DateTime } from 'luxon';
import { SleepType } from '../types';

/**
 * Classify a sleep as 'nap' or 'night'. There is a single nap/night boundary —
 * the baby's earliest target bedtime (`settings.targetBedtimeEarliest`, "HH:MM"
 * local) — so the predictor and the logger agree (a predicted catnap before the
 * earliest bedtime is also logged as a nap).
 *
 * A sleep is the NIGHT sleep when it:
 *   - starts before 5am (early-morning continuation of the night), OR
 *   - starts at/after the earliest target bedtime, OR
 *   - starts before bedtime but runs past local midnight (a long sleep that
 *     spills into the next day is the night, not a daytime catnap).
 * Everything else is a daytime nap.
 *
 * `endIso` is optional: when a sleep is still running (no end yet) only the
 * start-based rules apply; the past-midnight rule kicks in once it ends.
 */
export function classifySleep(
  startIso: string,
  endIso: string | null,
  tz: string,
  earliestBedtime: string,
): SleepType {
  const start = DateTime.fromISO(startIso, { zone: 'utc' }).setZone(tz);
  if (start.hour < 5) return 'night';

  const [h, m] = earliestBedtime.split(':').map(Number);
  const earliestMin = (Number.isFinite(h) ? h : 19) * 60 + (Number.isFinite(m) ? m : 0);
  if (start.hour * 60 + start.minute >= earliestMin) return 'night';

  if (endIso) {
    const end = DateTime.fromISO(endIso, { zone: 'utc' }).setZone(tz);
    // Past local midnight (>= the next day's 00:00) → spilled into the night.
    if (end.toMillis() >= start.startOf('day').plus({ days: 1 }).toMillis()) return 'night';
  }

  return 'nap';
}
