import { SleepType } from '../types';
import { localHour } from './time';

/**
 * Classify a sleep as 'nap' or 'night' from its local start hour.
 * A sleep that starts at/after the evening threshold (e.g. 18:00) OR before 5am
 * is the night sleep; everything else is a nap.
 */
export function classifySleep(
  startIso: string,
  tz: string,
  eveningThresholdHour: number,
): SleepType {
  const h = localHour(startIso, tz);
  if (h >= eveningThresholdHour || h < 5) return 'night';
  return 'nap';
}
