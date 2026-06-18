// Age-based daily sleep targets (MINUTES), from common pediatric wake-window /
// sleep-need guidance. Heuristic to gauge "sleep debt" — NOT medical advice.
import { ScalarAnchor, interpAnchors, roundTo } from './interpolate';

interface AgeTarget {
  totalMin: number; // total sleep per 24h
  dayNapMin: number; // total daytime nap sleep
  naps: number; // typical nap count
}

// Total sleep + day-nap minutes interpolate smoothly with exact age (anchor
// values match the old brackets at their boundary ages).
const TOTAL_ANCHORS: ScalarAnchor[] = [
  { age: 3, value: 15 * 60 },
  { age: 6, value: 14 * 60 },
  { age: 9, value: 14 * 60 },
  { age: 12, value: 14 * 60 },
  { age: 18, value: 13 * 60 + 30 },
  { age: 36, value: 13 * 60 },
  { age: 48, value: 12 * 60 },
];

const DAYNAP_ANCHORS: ScalarAnchor[] = [
  { age: 3, value: 5 * 60 },
  { age: 6, value: 210 },
  { age: 9, value: 180 },
  { age: 12, value: 150 },
  { age: 18, value: 135 },
  { age: 36, value: 90 },
  { age: 48, value: 60 },
];

// Nap COUNT stays a discrete step — dropping a nap is an event, not gradual.
const NAP_STEPS: { maxMonths: number; naps: number }[] = [
  { maxMonths: 3, naps: 4 },
  { maxMonths: 6, naps: 3 },
  { maxMonths: 9, naps: 3 },
  { maxMonths: 12, naps: 2 },
  { maxMonths: 18, naps: 2 },
  { maxMonths: 36, naps: 1 },
  { maxMonths: 999, naps: 1 },
];

export function ageTargetFor(ageMonths: number): AgeTarget {
  const naps = (NAP_STEPS.find((t) => ageMonths <= t.maxMonths) ?? NAP_STEPS[NAP_STEPS.length - 1])
    .naps;
  return {
    totalMin: roundTo(interpAnchors(ageMonths, TOTAL_ANCHORS), 5),
    dayNapMin: roundTo(interpAnchors(ageMonths, DAYNAP_ANCHORS), 5),
    naps,
  };
}
