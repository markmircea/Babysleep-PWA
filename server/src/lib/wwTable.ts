import { WwOverrides } from '../types';

/**
 * Default wake windows (MINUTES) by age, for 2-nap and 3-nap schedules.
 * These are sensible age-based starting points — every family can override them
 * per-baby (stored in babies.ww_overrides). Pick the first row whose maxMonths
 * is >= the baby's age in months.
 *
 *   two   -> [beforeNap1, beforeNap2, beforeBedtime]
 *   three -> [beforeNap1, beforeNap2, beforeNap3, beforeBedtime]
 */
interface WwRow {
  maxMonths: number;
  three: number[];
  two: number[];
}

export const WW_TABLE: WwRow[] = [
  { maxMonths: 4,   three: [90, 105, 120, 135],  two: [120, 135, 150] },
  { maxMonths: 6,   three: [135, 150, 165, 180], two: [165, 180, 210] },
  { maxMonths: 9,   three: [135, 150, 165, 180], two: [165, 195, 225] }, // Evie (~7mo) lives here
  { maxMonths: 12,  three: [150, 165, 180, 195], two: [180, 210, 240] },
  { maxMonths: 15,  three: [165, 180, 195, 210], two: [210, 225, 240] },
  { maxMonths: 18,  three: [180, 195, 210, 225], two: [240, 270, 300] },
  { maxMonths: 999, three: [180, 195, 210, 225], two: [300, 330, 360] },
];

export function defaultWindowsForAge(ageMonths: number): WwOverrides {
  const row = WW_TABLE.find((r) => ageMonths <= r.maxMonths) ?? WW_TABLE[WW_TABLE.length - 1];
  return { two: [...row.two], three: [...row.three] };
}
