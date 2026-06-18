import { WwOverrides } from '../types';
import { ArrayAnchor, interpArray } from './interpolate';

/**
 * Default wake windows (MINUTES) by age, for 2-nap and 3-nap schedules, as
 * age ANCHORS. The value at each anchor age matches the old bracket table; in
 * between, windows are linearly interpolated so they drift smoothly with her
 * exact age (recomputed every load) instead of snapping every ~3 months.
 * Below the first / above the last anchor the value is clamped.
 *
 *   two   -> [beforeNap1, beforeNap2, beforeBedtime]
 *   three -> [beforeNap1, beforeNap2, beforeNap3, beforeBedtime]
 */
const TWO_ANCHORS: ArrayAnchor[] = [
  { age: 4,  value: [120, 135, 150] },
  { age: 6,  value: [165, 180, 210] },
  { age: 9,  value: [165, 195, 225] },
  { age: 12, value: [180, 210, 240] },
  { age: 15, value: [210, 225, 240] },
  { age: 18, value: [240, 270, 300] },
  { age: 24, value: [300, 330, 360] },
];

const THREE_ANCHORS: ArrayAnchor[] = [
  { age: 4,  value: [90, 105, 120, 135] },
  { age: 6,  value: [135, 150, 165, 180] },
  { age: 9,  value: [135, 150, 165, 180] },
  { age: 12, value: [150, 165, 180, 195] },
  { age: 15, value: [165, 180, 195, 210] },
  { age: 18, value: [180, 195, 210, 225] },
  { age: 24, value: [180, 195, 210, 225] },
];

export function defaultWindowsForAge(ageMonths: number): WwOverrides {
  return {
    two: interpArray(ageMonths, TWO_ANCHORS),
    three: interpArray(ageMonths, THREE_ANCHORS),
  };
}
