import { DateTime } from 'luxon';
import { BabySettings, NapMode, PersonalModel, Session } from '../types';

/** Median of a numeric list (sorted copy). Returns null when empty. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Median of the most recent `n` samples (arrays are kept in chronological order),
 *  so recent days drive the value — a simple recency/trend weighting. */
function recentMedian(values: number[], n: number): number | null {
  return median(values.slice(-n));
}

function minutesBetween(startIso: string, endIso: string): number {
  return DateTime.fromISO(endIso, { zone: 'utc' }).diff(
    DateTime.fromISO(startIso, { zone: 'utc' }),
    'minutes',
  ).minutes;
}

function localMinuteOfDay(iso: string, tz: string): number {
  const d = DateTime.fromISO(iso, { zone: 'utc' }).setZone(tz);
  return d.hour * 60 + d.minute;
}

// Plausible bounds (minutes) — guards against gaps from missing/edited data.
const MIN_WINDOW = 20;
const MAX_WINDOW = 360;
const MIN_NIGHT = 300;
const MAX_NIGHT = 900;
const RECENT_SAMPLES = 10; // per-slot recency window

/**
 * Derive Evie's personal sleep model from her history (recency-weighted).
 *
 * A "day" runs from a morning wake (END of a night) through the naps that follow
 * until the next night STARTS. Per day we record each pre-nap wake window (by
 * position), the pre-bedtime window, the night-onset clock time, total day-nap
 * minutes, and the night's duration — then summarise with recent medians/means.
 */
export function derivePersonalModel(
  sessions: Session[],
  tz: string,
  settings: BabySettings,
  napMode: NapMode,
): PersonalModel {
  const slotCount = napMode === '2' ? 3 : 4;
  const napCount = slotCount - 1;

  const ended = sessions
    .filter((s) => s.endTime !== null)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const preNapWindows: number[][] = Array.from({ length: napCount }, () => []);
  const bedtimeWindows: number[] = [];
  const nightStartMins: number[] = [];
  const napCounts: number[] = [];
  const dayNapTotals: number[] = [];
  const nightDurations: number[] = [];
  let daysAnalyzed = 0;

  let i = 0;
  while (i < ended.length) {
    if (ended[i].type !== 'night') {
      i++;
      continue;
    }
    const morningWakeEnd = ended[i].endTime as string;

    const naps: Session[] = [];
    let j = i + 1;
    while (j < ended.length && ended[j].type === 'nap') {
      naps.push(ended[j]);
      j++;
    }
    const nextIsNight = j < ended.length && ended[j].type === 'night';

    if (naps.length > 0) {
      daysAnalyzed++;
      napCounts.push(naps.length);

      let prevWake = morningWakeEnd;
      let napTotal = 0;
      for (let k = 0; k < naps.length; k++) {
        const w = minutesBetween(prevWake, naps[k].startTime);
        if (k < napCount && w >= MIN_WINDOW && w <= MAX_WINDOW) preNapWindows[k].push(w);
        napTotal += minutesBetween(naps[k].startTime, naps[k].endTime as string);
        prevWake = naps[k].endTime as string;
      }
      dayNapTotals.push(napTotal);

      if (nextIsNight) {
        const nightStart = ended[j].startTime as string;
        const bw = minutesBetween(prevWake, nightStart);
        if (bw >= MIN_WINDOW && bw <= MAX_WINDOW) bedtimeWindows.push(bw);
        nightStartMins.push(localMinuteOfDay(nightStart, tz));
        const nd = minutesBetween(nightStart, ended[j].endTime as string);
        if (nd >= MIN_NIGHT && nd <= MAX_NIGHT) nightDurations.push(nd);
      }
    }

    i = nextIsNight ? j : Math.max(j, i + 1);
  }

  const perSlotWindows: (number | null)[] = [];
  const samplesPerSlot: number[] = [];
  for (let k = 0; k < napCount; k++) {
    perSlotWindows.push(recentMedian(preNapWindows[k], RECENT_SAMPLES));
    samplesPerSlot.push(Math.min(preNapWindows[k].length, RECENT_SAMPLES));
  }
  perSlotWindows.push(recentMedian(bedtimeWindows, RECENT_SAMPLES));
  samplesPerSlot.push(Math.min(bedtimeWindows.length, RECENT_SAMPLES));

  return {
    perSlotWindows,
    samplesPerSlot,
    typicalBedtimeLocalMin: recentMedian(nightStartMins, RECENT_SAMPLES),
    napsPerDay: median(napCounts),
    recentNightAvgMin: median(nightDurations.slice(-7)),
    typicalDayNapMin: median(dayNapTotals),
    daysAnalyzed,
  };
}
