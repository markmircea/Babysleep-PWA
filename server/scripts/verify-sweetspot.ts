/**
 * Behavior + invariant check for the time-aware SweetSpot engine — no DB needed.
 * Run:  npx tsx scripts/verify-sweetspot.ts   (from server/)
 *
 * Sections:
 *   1. Named scenarios (the observed screenshots + the freeze fix)
 *   2. Edge cases (no naps, too many naps, short naps, overtired cap, tz/midnight, junk input)
 *   3. Invariants that must hold for EVERY predict result, swept over many inputs
 *   4. Monotonic pivot: scanning the clock forward, catnap→bedtime happens once, never reverses
 */
import { DateTime } from 'luxon';
import { computeSweetSpot } from '../src/lib/sweetspot';
import { Baby, BabySettings, DEFAULT_SETTINGS, Session, WwOverrides } from '../src/types';

// Fixed, deterministic windows so we don't depend on the age table:
//   two   -> [beforeNap1, beforeNap2, beforeBedtime]
//   three -> [beforeNap1, beforeNap2, beforeNap3, beforeBedtime]
const WW: WwOverrides = { two: [180, 162, 195], three: [150, 165, 187, 200] };

function makeBaby(tz = 'UTC', overrides: Partial<BabySettings> = {}): Baby {
  const settings: BabySettings = { ...DEFAULT_SETTINGS, learningEnabled: false, ...overrides };
  return {
    id: 1,
    name: 'Evie',
    dob: '2025-06-26', // ~12 months on the test date
    timezone: tz,
    napMode: '2',
    wwOverrides: WW,
    settings,
    ageMonths: 12,
    ageMonthsExact: 12,
    recommendedSleep: { totalMin: 840, nightMin: 690, dayNapMin: 150, naps: 2 },
  };
}

let _id = 0;
/** start/end given as LOCAL times in `tz` (so scenarios read naturally). */
function sess(type: 'nap' | 'night', startLocal: string, endLocal: string | null, tz = 'UTC'): Session {
  return {
    id: ++_id,
    babyId: 1,
    startTime: DateTime.fromISO(startLocal, { zone: tz }).toUTC().toISO() as string,
    endTime: endLocal ? (DateTime.fromISO(endLocal, { zone: tz }).toUTC().toISO() as string) : null,
    type,
    durationMinutes: null,
    createdBy: 'test',
  };
}

const at = (hm: string, tz = 'UTC') => DateTime.fromISO(`2026-06-26T${hm}`, { zone: tz });
const localHM = (iso: string | undefined, tz = 'UTC') =>
  iso ? DateTime.fromISO(iso).setZone(tz).toFormat('HH:mm') : '—';
const minOfDay = (iso: string, tz: string) => {
  const d = DateTime.fromISO(iso).setZone(tz);
  return d.hour * 60 + d.minute;
};
const hmToMin = (hm: string) => {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
};

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  —  ' + detail : ''}`);
}

/** Assert the universal invariants of a predict result; returns false on any breach. */
function assertInvariants(ctx: string, baby: Baby, ss: any): boolean {
  if (ss.status !== 'predict') return true; // sleeping / no_data handled separately
  const tz = baby.timezone;
  const s = baby.settings;
  let ok = true;
  const fail = (why: string) => {
    ok = false;
    failures++;
    console.log(`FAIL  invariant: ${ctx}  —  ${why}  (${JSON.stringify(ss)})`);
  };

  if (ss.nextType !== 'nap' && ss.nextType !== 'night') fail(`bad nextType ${ss.nextType}`);
  if (!(ss.windowMinutes > 0)) fail(`windowMinutes not positive: ${ss.windowMinutes}`);

  const put = DateTime.fromISO(ss.predictedTime).toMillis();
  const onset = DateTime.fromISO(ss.asleepTime).toMillis();
  const wake = DateTime.fromISO(ss.basedOnWake).toMillis();
  const expectedSettling = ss.nextType === 'night' ? s.nightSettlingMin : s.napSettlingMin;
  if (ss.settlingMinutes !== expectedSettling) fail(`settling ${ss.settlingMinutes} != ${expectedSettling}`);
  if (Math.round((onset - put) / 60000) !== expectedSettling) fail('asleep - putDown != settling');
  if (onset <= wake) fail('onset is not after the wake it anchors to');

  if (ss.nextType === 'night') {
    // Bedtime onset must stay within the target evening window (clamped/pulled).
    const m = minOfDay(ss.asleepTime, tz);
    const lo = hmToMin(s.targetBedtimeEarliest);
    const hi = Math.max(lo, hmToMin(s.targetBedtimeLatest));
    if (m < lo - 1 || m > hi + 1) fail(`bedtime ${localHM(ss.asleepTime, tz)} outside [${s.targetBedtimeEarliest}, ${s.targetBedtimeLatest}]`);
  }
  return ok;
}

// ---------------------------------------------------------------------------
console.log('--- 1. Named scenarios ---');
{
  const sessions = [
    sess('night', '2026-06-25T19:00', '2026-06-26T05:42'),
    sess('nap', '2026-06-26T08:30', '2026-06-26T09:30'),
    sess('nap', '2026-06-26T12:42', '2026-06-26T13:42'), // lastWake 13:42; bridge would land ~16:18
  ];
  const baby = makeBaby();

  let ss = computeSweetSpot(baby, sessions, '2', at('15:00'));
  check('2-nap @15:00 offers catnap', ss.nextType === 'nap', `putDown=${localHM(ss.predictedTime)}`);

  ss = computeSweetSpot(baby, sessions, '2', at('17:30'));
  check('2-nap @17:30 surfaces "now" (no stale time)',
    ss.nextType === 'nap' && ss.asleepTime === at('17:30').toUTC().toISO(),
    `asleepBy=${localHM(ss.asleepTime)}`);

  ss = computeSweetSpot(baby, sessions, '2', at('18:41'));
  check('2-nap @18:41 PIVOTS to bedtime (the freeze fix)', ss.nextType === 'night',
    `putDown=${localHM(ss.predictedTime)}`);

  const e2 = computeSweetSpot(baby, sessions, '2', at('15:00'));
  const e3 = computeSweetSpot(baby, sessions, '3', at('15:00'));
  check('3-nap predicts later than 2-nap', (e3.asleepTime ?? '') > (e2.asleepTime ?? ''),
    `2=${localHM(e2.asleepTime)} 3=${localHM(e3.asleepTime)}`);
}

// ---------------------------------------------------------------------------
console.log('\n--- 2. Edge cases ---');

// 2a. No naps yet today → predict nap 1, never pivots in the morning.
{
  const baby = makeBaby();
  const sessions = [sess('night', '2026-06-25T19:00', '2026-06-26T06:00')]; // woke 6:00, no naps
  const ss = computeSweetSpot(baby, sessions, '2', at('07:30'));
  check('no naps yet → nap 1 predicted', ss.nextType === 'nap' && ss.napsToday === 0,
    `window=${ss.windowMinutes} putDown=${localHM(ss.predictedTime)}`);
  assertInvariants('no-naps-morning', baby, ss);
}

// 2b. More naps than the schedule (4 naps on a 2-nap day) → bedtime slot, still sane.
{
  const baby = makeBaby();
  const sessions = [
    sess('night', '2026-06-25T19:00', '2026-06-26T06:00'),
    sess('nap', '2026-06-26T08:00', '2026-06-26T08:40'),
    sess('nap', '2026-06-26T10:30', '2026-06-26T11:10'),
    sess('nap', '2026-06-26T13:00', '2026-06-26T13:40'),
    sess('nap', '2026-06-26T15:30', '2026-06-26T16:00'), // lastWake 16:00
  ];
  const ss = computeSweetSpot(baby, sessions, '2', at('16:30'));
  check('4 naps on 2-nap day → handled (nap bridge or bedtime)',
    (ss.nextType === 'nap' || ss.nextType === 'night') && ss.napsToday === 4);
  assertInvariants('too-many-naps', baby, ss);
}

// 2c. Short last nap (30 min) shortens the NEXT window vs a full (90 min) nap.
{
  const shortBaby = makeBaby();
  const fullBaby = makeBaby();
  const shortDay = [
    sess('night', '2026-06-25T19:00', '2026-06-26T05:42'),
    sess('nap', '2026-06-26T09:00', '2026-06-26T09:30'), // 30 min — short
  ];
  const fullDay = [
    sess('night', '2026-06-25T19:00', '2026-06-26T05:42'),
    sess('nap', '2026-06-26T09:00', '2026-06-26T10:30'), // 90 min — full
  ];
  const ssShort = computeSweetSpot(shortBaby, shortDay, '3', at('09:31'));
  const ssFull = computeSweetSpot(fullBaby, fullDay, '3', at('10:31'));
  check('short nap → next window shorter than after a full nap',
    (ssShort.windowMinutes ?? 0) < (ssFull.windowMinutes ?? 0),
    `short=${ssShort.windowMinutes} full=${ssFull.windowMinutes}`);
  check('short nap surfaces a "short" reason',
    !!ssShort.factors?.some((f: string) => f.includes('short')));
}

// 2d. Overtired pull is capped and never crosses earliest bedtime.
{
  // base bedtime well after earliest so the pull has room to move it
  const lateWake = [
    sess('night', '2026-06-25T19:00', '2026-06-26T05:42'),
    sess('nap', '2026-06-26T08:30', '2026-06-26T09:30'),
    sess('nap', '2026-06-26T15:30', '2026-06-26T16:30'), // lastWake 16:30 → base bed ~19:45
  ];
  const a = computeSweetSpot(makeBaby('UTC', { overtiredFactor: 0.25 }), lateWake, '2', at('22:00'));
  const b = computeSweetSpot(makeBaby('UTC', { overtiredFactor: 0.25 }), lateWake, '2', at('23:30'));
  check('overtired pull is capped (more overdue ⇒ same bedtime once capped)',
    a.nextType === 'night' && a.asleepTime === b.asleepTime,
    `@22:00=${localHM(a.asleepTime)} @23:30=${localHM(b.asleepTime)}`);
  const lo = hmToMin(DEFAULT_SETTINGS.targetBedtimeEarliest);
  check('overtired pull never crosses earliest bedtime', minOfDay(a.asleepTime!, 'UTC') >= lo,
    `bed=${localHM(a.asleepTime)} earliest=${DEFAULT_SETTINGS.targetBedtimeEarliest}`);

  // When base bedtime is already AT earliest, the pull is a no-op (no false "earlier" claim).
  const earlyWake = [
    sess('night', '2026-06-25T19:00', '2026-06-26T05:42'),
    sess('nap', '2026-06-26T08:30', '2026-06-26T09:30'),
    sess('nap', '2026-06-26T12:00', '2026-06-26T13:00'), // base bed clamps to earliest
  ];
  const c = computeSweetSpot(makeBaby(), earlyWake, '2', at('19:30'));
  check('pull no-op when already at earliest (no bogus "earlier" reason)',
    c.nextType === 'night' && !c.factors?.some((f: string) => f.includes('earlier, so bedtime')) &&
    minOfDay(c.asleepTime!, 'UTC') === hmToMin(DEFAULT_SETTINGS.targetBedtimeEarliest));
}

// 2e. Timezone + cross-UTC-midnight: LA bedtime stays within the LA evening window.
{
  const tz = 'America/Los_Angeles';
  const baby = makeBaby(tz);
  const sessions = [
    sess('night', '2026-06-25T19:00', '2026-06-26T06:00', tz),
    sess('nap', '2026-06-26T09:00', '2026-06-26T10:00', tz),
    sess('nap', '2026-06-26T13:00', '2026-06-26T14:00', tz), // lastWake 14:00 LA
  ];
  const ss = computeSweetSpot(baby, sessions, '2', at('20:00', tz)); // 8pm LA → pivot to bedtime
  const within = ss.nextType === 'night' &&
    minOfDay(ss.asleepTime!, tz) >= hmToMin('19:00') &&
    minOfDay(ss.asleepTime!, tz) <= hmToMin('20:30');
  check('LA tz: bedtime lands in the LA evening window (cross-UTC-midnight ok)', within,
    `bed(LA)=${localHM(ss.asleepTime, tz)}`);
  assertInvariants('la-tz', baby, ss);
}

// 2f. State passthrough: active session → sleeping; empty → no_data.
{
  const baby = makeBaby();
  const napping = [sess('nap', '2026-06-26T13:00', null)];
  check('active nap → sleeping', computeSweetSpot(baby, napping, '2', at('13:30')).status === 'sleeping');
  check('no sessions → no_data', computeSweetSpot(baby, [], '2', at('13:30')).status === 'no_data');
}

// 2g. Junk input: lastWake in the FUTURE relative to now → no crash, sane positive window.
{
  const baby = makeBaby();
  const sessions = [
    sess('night', '2026-06-25T19:00', '2026-06-26T05:42'),
    sess('nap', '2026-06-26T12:42', '2026-06-26T13:42'),
  ];
  const ss = computeSweetSpot(baby, sessions, '2', at('10:00')); // now BEFORE lastWake
  check('now before lastWake → still a sane predict', ss.status === 'predict' && (ss.windowMinutes ?? 0) > 0);
  assertInvariants('now-before-wake', baby, ss);
}

// 2h. Misconfigured bedtime (latest < earliest) → must not throw / invert.
{
  const baby = makeBaby('UTC', { targetBedtimeEarliest: '20:00', targetBedtimeLatest: '19:00' });
  const sessions = [
    sess('night', '2026-06-25T19:00', '2026-06-26T05:42'),
    sess('nap', '2026-06-26T08:30', '2026-06-26T09:30'),
    sess('nap', '2026-06-26T12:42', '2026-06-26T13:42'),
  ];
  const ss = computeSweetSpot(baby, sessions, '2', at('21:00'));
  check('latest<earliest misconfig → handled', ss.status === 'predict');
  assertInvariants('bad-bedtime-config', baby, ss);
}

// 2i. Learning ON: blended windows from real multi-day history → no crash, invariants hold.
{
  const baby = makeBaby('UTC', { learningEnabled: true });
  const hist: Session[] = [];
  // 5 prior days, each: night 19:30→06:00, nap 09:00-10:00, nap 13:00-14:30.
  const days = ['21', '22', '23', '24', '25'];
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    const nd = String(Number(d) + 1).padStart(2, '0');
    hist.push(sess('night', `2026-06-${d}T19:30`, `2026-06-${nd}T06:00`));
    hist.push(sess('nap', `2026-06-${nd}T09:00`, `2026-06-${nd}T10:00`));
    hist.push(sess('nap', `2026-06-${nd}T13:00`, `2026-06-${nd}T14:30`)); // lastWake 14:30 on 26th
  }
  for (const n of ['15:00', '18:30', '21:00']) {
    const ss = computeSweetSpot(baby, hist, '2', at(n));
    const okStatus = ss.status === 'predict' && (ss.source === 'blended' || ss.source === 'age');
    check(`learning ON @${n}: blended predict, invariants hold`, okStatus && assertInvariants(`learning-${n}`, baby, ss),
      `source=${ss.source} next=${ss.nextType} window=${ss.windowMinutes}`);
  }
}

// ---------------------------------------------------------------------------
console.log('\n--- 3. Invariants over a swept grid ---');
{
  let count = 0;
  let breaches = 0;
  const tzs = ['UTC', 'America/Los_Angeles', 'Asia/Kolkata'];
  const wakes = ['06:30', '09:15', '12:42', '15:30', '17:10'];
  const nows = ['07:00', '10:00', '13:00', '16:00', '18:41', '20:15', '22:30'];
  for (const tz of tzs) {
    const baby = makeBaby(tz);
    for (const mode of ['2', '3'] as const) {
      for (const w of wakes) {
        const sessions = [
          sess('night', '2026-06-25T19:00', '2026-06-26T05:42', tz),
          sess('nap', '2026-06-26T08:00', '2026-06-26T08:45', tz),
          sess('nap', `2026-06-26T${w}`, `2026-06-26T${w}`.replace(/T(\d+):(\d+)/, (_m, h) => `T${h}:59`), tz),
        ];
        for (const n of nows) {
          const ss = computeSweetSpot(baby, sessions, mode, at(n, tz));
          count++;
          if (!assertInvariants(`grid tz=${tz} mode=${mode} wake=${w} now=${n}`, baby, ss)) breaches++;
        }
      }
    }
  }
  check(`all ${count} swept results hold every invariant`, breaches === 0, `${breaches} breaches`);
}

// ---------------------------------------------------------------------------
console.log('\n--- 4. Monotonic pivot (catnap → bedtime, never reverses) ---');
function monotonic(mode: '2' | '3', label: string) {
  const baby = makeBaby();
  const sessions = [
    sess('night', '2026-06-25T19:00', '2026-06-26T05:42'),
    sess('nap', '2026-06-26T08:30', '2026-06-26T09:30'),
    sess('nap', '2026-06-26T12:42', '2026-06-26T13:42'),
  ];
  const types: string[] = [];
  for (let m = 14 * 60; m <= 22 * 60; m += 5) {
    const now = DateTime.fromISO('2026-06-26', { zone: 'UTC' }).plus({ minutes: m });
    types.push(computeSweetSpot(baby, sessions, mode, now).nextType ?? '?');
  }
  const firstNight = types.indexOf('night');
  const noReverse = firstNight === -1 || types.slice(firstNight).every((t) => t === 'night');
  check(`${label}: exactly one catnap→bedtime transition, never reverts`, noReverse,
    `seq=${types.join('').replace(/nap/g, 'n').replace(/night/g, 'B')}`);
}
monotonic('2', '2-nap');
monotonic('3', '3-nap');

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILING`}`);
process.exit(failures === 0 ? 0 : 1);
