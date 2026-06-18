// Age-based daily sleep targets (MINUTES), from common pediatric wake-window /
// sleep-need guidance. Heuristic to gauge "sleep debt" — NOT medical advice.
interface AgeTarget {
  maxMonths: number;
  totalMin: number; // total sleep per 24h
  dayNapMin: number; // total daytime nap sleep
  naps: number; // typical nap count
}

const TARGETS: AgeTarget[] = [
  { maxMonths: 3, totalMin: 15 * 60, dayNapMin: 5 * 60, naps: 4 },
  { maxMonths: 6, totalMin: 14 * 60, dayNapMin: 210, naps: 3 },
  { maxMonths: 9, totalMin: 14 * 60, dayNapMin: 180, naps: 3 }, // Evie (~7mo)
  { maxMonths: 12, totalMin: 14 * 60, dayNapMin: 150, naps: 2 },
  { maxMonths: 18, totalMin: 13 * 60 + 30, dayNapMin: 135, naps: 2 },
  { maxMonths: 36, totalMin: 13 * 60, dayNapMin: 90, naps: 1 },
  { maxMonths: 999, totalMin: 12 * 60, dayNapMin: 60, naps: 1 },
];

export function ageTargetFor(ageMonths: number): AgeTarget {
  return TARGETS.find((t) => ageMonths <= t.maxMonths) ?? TARGETS[TARGETS.length - 1];
}
