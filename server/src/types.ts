// Shared domain types for the BabySleep API.
// The web client mirrors these in web/src/api/types.ts — keep them in sync.

export type NapMode = '2' | '3';
export type SleepType = 'nap' | 'night';

/** Wake-window lengths in MINUTES. The last element of each array is the
 *  pre-bedtime window; the rest precede each nap.
 *  two   -> [beforeNap1, beforeNap2, beforeBedtime]            (length 3)
 *  three -> [beforeNap1, beforeNap2, beforeNap3, beforeBedtime](length 4) */
export interface WwOverrides {
  two: number[];
  three: number[];
}

/** Tunable knobs for the adaptive SweetSpot model. Stored per-baby (merged
 *  with DEFAULT_SETTINGS on read), all editable in Settings. */
export interface BabySettings {
  targetBedtimeEarliest: string; // "HH:MM" local — a predicted sleep before this is a catnap
  targetBedtimeLatest: string;   // "HH:MM" local — bedtime is clamped to <= this
  shortNapThresholdMin: number;  // naps shorter than this shorten the NEXT wake window
  shortNapFactor: number;        // shortenMinutes = (threshold - napLen) * factor
  shortNapMaxShortenMin: number; // cap on the shortening
  minWindowMin: number;          // floor for any wake window
  napSettlingMin: number;        // typical put-down -> asleep latency for naps
  nightSettlingMin: number;      // typical put-down -> asleep latency for bedtime
  maxBedtimeWindowMin: number;   // health cap on the pre-bedtime wake window (nudges bedtime earlier)
  learningEnabled: boolean;      // blend Evie's own history into the windows
  learningWindowDays: number;    // history lookback for learning
  recentDays: number;            // recency window — recent days weighted for trend
  minSamplesPerSlot: number;     // samples needed before personal data influences a slot
  fullConfidenceSamples: number; // sample count at which learning weight hits its max
  maxLearningWeight: number;     // cap on personal weight (0..1)
  dayDebtFactor: number;         // window shift per min of day-nap surplus/deficit
  lastNightFactor: number;       // window shift per min of last-night surplus/deficit
  maxAdjustMin: number;          // cap on total +/- adjustment from all smart factors
  overtiredFactor: number;       // when a nap window is missed, bedtime moves earlier by this * minutes overdue
  overtiredMaxPullMin: number;   // cap on the overtired earlier-bedtime pull
  vitaminDEnabled: boolean;      // daily Vitamin D (Vigantol) reminder, family-wide
  vitaminDTime: string;          // "HH:MM" local time for the reminder
}

export const DEFAULT_SETTINGS: BabySettings = {
  targetBedtimeEarliest: '19:00',
  targetBedtimeLatest: '20:30',
  shortNapThresholdMin: 45,
  shortNapFactor: 0.8,
  shortNapMaxShortenMin: 45,
  minWindowMin: 45,
  napSettlingMin: 15,
  nightSettlingMin: 30,
  maxBedtimeWindowMin: 195,
  learningEnabled: true,
  learningWindowDays: 21,
  recentDays: 10,
  minSamplesPerSlot: 3,
  fullConfidenceSamples: 10,
  maxLearningWeight: 0.8,
  dayDebtFactor: 0.2,
  lastNightFactor: 0.1,
  maxAdjustMin: 30,
  overtiredFactor: 0.25,
  overtiredMaxPullMin: 30,
  vitaminDEnabled: false,
  vitaminDTime: '09:00',
};

export interface Baby {
  id: number;
  name: string;
  dob: string;                 // YYYY-MM-DD
  timezone: string;            // IANA, e.g. "America/Los_Angeles"
  napMode: NapMode;
  wwOverrides: WwOverrides | null;
  settings: BabySettings;       // merged with DEFAULT_SETTINGS
  ageMonths: number;            // whole months from dob (for display)
  ageMonthsExact: number;       // fractional months from dob (for age-based calc)
  recommendedSleep: RecommendedSleep; // age-based medical sleep guidance (updates with age)
}

/** Age-based recommended sleep (MINUTES), derived from her exact age. */
export interface RecommendedSleep {
  totalMin: number;  // total per 24h
  nightMin: number;  // ≈ total − day naps
  dayNapMin: number; // total daytime naps
  naps: number;      // typical nap count
}

export interface Session {
  id: number;
  babyId: number;
  startTime: string;            // ISO-8601 UTC (e.g. 2026-06-16T13:11:00.000Z)
  endTime: string | null;       // ISO-8601 UTC or null while running
  type: SleepType;
  durationMinutes: number | null;
  createdBy: string | null;     // who logged it: caregiver/device label, 'import', or null
}

/** What we learned from Evie's own sleep history (per the learning window). */
export interface PersonalModel {
  perSlotWindows: (number | null)[]; // recency-weighted median window per slot (null if too few samples)
  samplesPerSlot: number[];          // sample count behind each slot
  typicalBedtimeLocalMin: number | null; // recent median night-start, minutes from local midnight
  napsPerDay: number | null;             // median nap count per day
  recentNightAvgMin: number | null;      // avg of the last ~7 night durations (min)
  typicalDayNapMin: number | null;       // median total day-nap minutes per day
  daysAnalyzed: number;
}

export type SweetSpotStatus = 'predict' | 'sleeping' | 'no_data';
export type WindowSource = 'age' | 'blended';

export interface SweetSpot {
  status: SweetSpotStatus;
  nextType?: SleepType;         // 'nap' or 'night' (bedtime) — when status === 'predict'
  predictedTime?: string;       // ISO-8601 UTC — the SweetSpot: when to START putting her down
  asleepTime?: string;          // ISO-8601 UTC — expected sleep onset (predictedTime + settling)
  windowMinutes?: number;       // wake window to sleep ONSET (after adjustments)
  settlingMinutes?: number;     // settling buffer subtracted to get the put-down SweetSpot
  basedOnWake?: string;         // ISO-8601 UTC — the wake time we anchored to
  napsToday?: number;           // naps already completed since this morning's wake
  source?: WindowSource;        // whether the window came from the age table or blended with history
  note?: string;                // human-readable explanation of any adjustment
  factors?: string[];           // transparent breakdown of what moved the time
  message?: string;
}
