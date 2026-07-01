import { DateTime } from 'luxon';
import {
  Baby,
  BabySettings,
  NapMode,
  PersonalModel,
  Session,
  SweetSpot,
  WwOverrides,
} from '../types';
import { defaultWindowsForAge } from './wwTable';
import { derivePersonalModel } from './history';
import { ageTargetFor } from './ageTargets';

/** Age-based (or override) wake windows for a schedule, before any learning. */
function ageWindows(baby: Baby, napMode: NapMode): number[] {
  const base: WwOverrides = baby.wwOverrides ?? defaultWindowsForAge(baby.ageMonthsExact);
  return napMode === '2' ? base.two : base.three;
}

/**
 * Blend the age table with Evie's learned per-slot windows. Each slot's personal
 * weight scales with how many samples back it (capped at maxLearningWeight), and
 * only kicks in past minSamplesPerSlot.
 */
function effectiveWindows(
  baby: Baby,
  napMode: NapMode,
  personal: PersonalModel | null,
): { windows: number[]; blended: boolean[] } {
  const age = ageWindows(baby, napMode);
  const s = baby.settings;
  if (!s.learningEnabled || !personal || personal.daysAnalyzed === 0) {
    return { windows: age, blended: age.map(() => false) };
  }
  const blended: boolean[] = [];
  const windows = age.map((a, i) => {
    const p = personal.perSlotWindows[i];
    const samples = personal.samplesPerSlot[i] ?? 0;
    if (p == null || samples < s.minSamplesPerSlot) {
      blended.push(false);
      return a;
    }
    const w = Math.min(samples / s.fullConfidenceSamples, 1) * s.maxLearningWeight;
    blended.push(true);
    return Math.round(w * p + (1 - w) * a);
  });
  return { windows, blended };
}

/** Whole minutes → parent-facing duration copy, e.g. "8h 53m" / "45m". */
function fmtDur(min: number): string {
  const t = Math.max(0, Math.round(min));
  const h = Math.floor(t / 60);
  const m = t % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function parseHM(hm: string): { hour: number; minute: number } {
  const [h, m] = hm.split(':').map((x) => Number(x));
  return { hour: Number.isFinite(h) ? h : 19, minute: Number.isFinite(m) ? m : 0 };
}

function durationMin(s: Session): number | null {
  if (s.durationMinutes != null) return s.durationMinutes;
  if (s.endTime == null) return null;
  return Math.round(
    DateTime.fromISO(s.endTime, { zone: 'utc' }).diff(
      DateTime.fromISO(s.startTime, { zone: 'utc' }),
      'minutes',
    ).minutes,
  );
}

function clampDT(dt: DateTime, lo: DateTime, hi: DateTime): DateTime {
  if (dt.toMillis() < lo.toMillis()) return lo;
  if (dt.toMillis() > hi.toMillis()) return hi;
  return dt;
}

/** A bridging catnap is only worth offering if she could fall asleep and get at
 *  least this many minutes of nap in BEFORE the earliest target bedtime. Past
 *  that point a late catnap just pushes bedtime later, so we pivot to bedtime. */
const MIN_BRIDGE_NAP_MIN = 30;

/**
 * Adaptive SweetSpot predictor.
 *
 *   predicted = lastWake + effectiveWindow[slot]   (anchored to her last wake)
 *
 * with adaptive behaviors layered on the age table:
 *   1. learning   — blend Evie's own per-slot medians into the windows.
 *   2. short-nap  — shorten the next window after a short nap.
 *   3. bedtime    — decide nap-vs-bedtime against a target bedtime window, offering
 *                   a bridging catnap when the prediction lands early enough.
 *   4. time-aware — when a nap window is MISSED (she's awake well past it), stop
 *                   recommending a stale catnap: pivot to an earlier bedtime once a
 *                   catnap can no longer fit, and pull bedtime earlier the more
 *                   overtired she is. `now` drives this (defaults to the clock).
 *
 * `sessions` should include both the recent state and the learning-window history.
 */
export function computeSweetSpot(
  baby: Baby,
  sessions: Session[],
  napMode: NapMode,
  now: DateTime = DateTime.utc(),
): SweetSpot {
  const settings: BabySettings = baby.settings;
  const tz = baby.timezone;

  const sorted = [...sessions].sort((a, b) => a.startTime.localeCompare(b.startTime));

  const active = sorted.find((s) => s.endTime === null);
  if (active) {
    return {
      status: 'sleeping',
      message: active.type === 'night' ? 'Asleep for the night' : 'Napping',
    };
  }

  const ended = sorted.filter((s) => s.endTime !== null);
  if (ended.length === 0) {
    return { status: 'no_data', message: 'Track a sleep to see the SweetSpot' };
  }

  const personal = settings.learningEnabled
    ? derivePersonalModel(ended, tz, settings, napMode)
    : null;
  const { windows, blended } = effectiveWindows(baby, napMode, personal);

  // Most recent wake = the session that ENDED most recently. Anchoring on
  // end-time (not start-time order) keeps a long record that ends after a
  // later-logged nap from being bypassed by overlapping/out-of-order data.
  const lastSleep = ended.reduce((a, b) =>
    (b.endTime as string) > (a.endTime as string) ? b : a,
  );
  const lastWake = lastSleep.endTime as string;

  // This morning's wake = the most recently-ending NIGHT session.
  let morningWake: string | null = null;
  let morningNight: Session | null = null;
  for (const s of ended) {
    if (s.type === 'night' && (morningWake === null || (s.endTime as string) > morningWake)) {
      morningWake = s.endTime as string;
      morningNight = s;
    }
  }

  const napsToday = ended.filter(
    (s) => s.type === 'nap' && (morningWake === null || s.startTime > morningWake),
  ).length;

  const napCount = windows.length - 1; // last entry is the bedtime window
  const slot = Math.min(napsToday, napCount);
  const isBedtimeSlot = slot >= napCount;

  const lastWakeDT = DateTime.fromISO(lastWake, { zone: 'utc' });

  // Tonight's bedtime window, anchored to the local DAY she last woke — NOT the
  // predicted instant — so a prediction that rolls past local midnight still
  // compares against the correct evening. Seeded from her real sleep-onset times.
  const anchorLocal = lastWakeDT.setZone(tz);
  const e = parseHM(settings.targetBedtimeEarliest);
  const l = parseHM(settings.targetBedtimeLatest);
  const targetEarliest = anchorLocal.set({ hour: e.hour, minute: e.minute, second: 0, millisecond: 0 });
  let targetLatest = anchorLocal.set({ hour: l.hour, minute: l.minute, second: 0, millisecond: 0 });
  if (targetLatest.toMillis() < targetEarliest.toMillis()) targetLatest = targetEarliest;

  // --- Smart, bounded, transparent adjustments to the wake window ---
  // Each factor nudges the window (negative = shorter = sleep sooner); the sum is
  // capped at ±maxAdjustMin so the prediction stays sane and explainable.
  const lastDur = durationMin(lastSleep);
  const factors: string[] = [];
  let delta = 0;

  // 1) Short last nap → shorten the next window.
  if (lastSleep.type === 'nap' && lastDur != null && lastDur < settings.shortNapThresholdMin) {
    const d = -Math.min(
      Math.round((settings.shortNapThresholdMin - lastDur) * settings.shortNapFactor),
      settings.shortNapMaxShortenMin,
    );
    if (d !== 0) {
      delta += d;
      factors.push(`last nap was short (${fmtDur(lastDur)}), so sleep may come a little sooner`);
    }
  }

  // 2) Day-sleep debt vs age target → under-napped means more tired, sleep sooner.
  const target = ageTargetFor(baby.ageMonthsExact);
  const dayNapSoFar = ended
    .filter((s) => s.type === 'nap' && (morningWake === null || s.startTime > morningWake))
    .reduce((sum, s) => sum + (durationMin(s) ?? 0), 0);
  if (napsToday > 0 && target.naps > 0) {
    const expectedNap = Math.round(target.dayNapMin * (Math.min(napsToday, target.naps) / target.naps));
    // Shorten-only: under-napped → sleep sooner. A good/long nap doesn't push sleep later.
    const d = Math.max(-20, Math.min(0, Math.round(-(expectedNap - dayNapSoFar) * settings.dayDebtFactor)));
    if (d !== 0) {
      delta += d;
      factors.push(
        `daytime naps are running short (${fmtDur(dayNapSoFar)} so far vs ~${fmtDur(expectedNap)} by now), so sleep may come a little sooner`,
      );
    }
  }

  // 3) Last night vs her recent average → short night means more tired today.
  if (personal?.recentNightAvgMin != null && morningNight) {
    const lastNightDur = durationMin(morningNight);
    if (lastNightDur != null) {
      const avg = Math.round(personal.recentNightAvgMin);
      // Shorten-only: a short night → more tired today → sleep sooner.
      const d = Math.max(-15, Math.min(0, Math.round(-(avg - lastNightDur) * settings.lastNightFactor)));
      if (d !== 0) {
        delta += d;
        factors.push(
          `last night ran a bit shorter than usual (${fmtDur(lastNightDur)} vs her usual ~${fmtDur(avg)}), so sleep may come a little sooner`,
        );
      }
    }
  }

  delta = Math.max(-settings.maxAdjustMin, Math.min(settings.maxAdjustMin, delta));
  const adjust = (base: number): number => Math.max(base + delta, settings.minWindowMin);

  let nextType: 'nap' | 'night';
  let windowMinutes: number; // wake window to SLEEP ONSET (her IDEAL window)
  let usedSlot: number;
  let onset: DateTime; // expected sleep ONSET we surface (clamped to "now" when overdue)

  // Bedtime onset: her pre-bed window, capped + clamped to the target evening, then
  // pulled earlier when she's overtired (awake well past a missed nap window).
  const computeBedtime = (missedOnset: DateTime | null): { onset: DateTime; win: number } => {
    const bedRaw = windows[napCount];
    const win = adjust(Math.min(bedRaw, settings.maxBedtimeWindowMin));
    let o = clampDT(lastWakeDT.plus({ minutes: win }), targetEarliest, targetLatest);
    if (bedRaw > settings.maxBedtimeWindowMin)
      factors.unshift('bedtime kept a little earlier to avoid an overtired night');
    if (missedOnset) {
      const overdueMin = Math.max(0, Math.round(now.diff(missedOnset, 'minutes').minutes));
      const pull = Math.min(
        Math.round(settings.overtiredFactor * overdueMin),
        settings.overtiredMaxPullMin,
      );
      if (pull > 0) {
        const pulled = o.minus({ minutes: pull });
        const clamped = pulled.toMillis() < targetEarliest.toMillis() ? targetEarliest : pulled;
        // Only claim "earlier" if it actually moved (no-op once already at the earliest).
        if (clamped.toMillis() < o.toMillis()) {
          o = clamped;
          factors.unshift("she's been up well past her nap window, so bedtime's a bit earlier");
        }
      }
    }
    return { onset: o, win: Math.round(o.diff(lastWakeDT, 'minutes').minutes) };
  };

  // A nap (scheduled or bridging) is only worth it if she could still get
  // MIN_BRIDGE_NAP_MIN of sleep in before the earliest bedtime — measured from when
  // she could ACTUALLY fall asleep (max of the ideal onset and now). Past that, a
  // late catnap only pushes bedtime later, so we pivot to bedtime instead.
  const napFits = (idealOnset: DateTime): boolean =>
    Math.max(idealOnset.toMillis(), now.toMillis()) + MIN_BRIDGE_NAP_MIN * 60_000 <=
    targetEarliest.toMillis();

  if (!isBedtimeSlot) {
    // A scheduled daytime nap.
    const idealWindow = adjust(windows[slot]);
    const idealOnset = lastWakeDT.plus({ minutes: idealWindow });
    if (napFits(idealOnset)) {
      nextType = 'nap';
      usedSlot = slot;
      windowMinutes = idealWindow;
      // Surface "now" once the ideal onset is in the past, so the card says
      // "put her down now" instead of a stale time that keeps drifting overdue.
      onset = idealOnset.toMillis() > now.toMillis() ? idealOnset : now;
    } else {
      // Missed the nap window this late in the day → head to an earlier bedtime.
      nextType = 'night';
      usedSlot = napCount;
      const b = computeBedtime(idealOnset);
      onset = b.onset;
      windowMinutes = b.win;
      factors.unshift('missed the nap window, so heading to an earlier bedtime');
    }
  } else {
    // Bedtime slot: offer a bridging CATNAP (nap-length window) while one could still
    // fit before the bedtime window; otherwise BEDTIME (capped, clamped, overtired-pulled).
    const napSlot = Math.max(0, napCount - 1);
    const catnapWindow = adjust(windows[napSlot]);
    const catnapOnset = lastWakeDT.plus({ minutes: catnapWindow });

    if (napFits(catnapOnset)) {
      nextType = 'nap';
      usedSlot = napSlot;
      windowMinutes = catnapWindow;
      onset = catnapOnset.toMillis() > now.toMillis() ? catnapOnset : now;
      factors.unshift('a short catnap to bridge to bedtime');
    } else {
      nextType = 'night';
      usedSlot = napCount;
      const b = computeBedtime(catnapOnset);
      onset = b.onset;
      windowMinutes = b.win;
    }
  }

  // SweetSpot = when to START putting her down: onset minus her settling time.
  const settlingMinutes = nextType === 'night' ? settings.nightSettlingMin : settings.napSettlingMin;
  const putDown = onset.minus({ minutes: settlingMinutes });

  return {
    status: 'predict',
    nextType,
    predictedTime: putDown.toUTC().toISO() as string,
    asleepTime: onset.toUTC().toISO() as string,
    windowMinutes,
    settlingMinutes,
    basedOnWake: lastWake,
    napsToday,
    source: blended[usedSlot] ? 'blended' : 'age',
    note: factors.length ? factors.join('; ') : undefined,
    factors: factors.length ? factors : undefined,
  };
}
