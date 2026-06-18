// Pure helpers for the Reports views. All inputs are ISO-8601 UTC strings;
// everything here is computed in the browser's LOCAL timezone (which for this
// family is Europe/Bucharest). No React, no I/O — easy to reason about/test.

import type { Session } from '../api/types';

export interface DayGroup {
  date: string; // local YYYY-MM-DD of the session start
  label: string; // e.g. "Tue Jun 16"
  sessions: Session[]; // ascending by start
  napCount: number;
  napMinutes: number;
  nightMinutes: number;
  totalMinutes: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Minutes of a session (uses durationMinutes, else end-start, else 0 for active). */
export function sessionMinutes(s: Session): number {
  if (s.durationMinutes != null) return s.durationMinutes;
  if (!s.endTime) return 0;
  return Math.round((Date.parse(s.endTime) - Date.parse(s.startTime)) / 60000);
}

/** Local YYYY-MM-DD of an ISO instant. */
export function localDateKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse a local YYYY-MM-DD to a local Date at the given hour. */
function localDateAt(dateKey: string, hour = 0): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, hour, 0, 0, 0);
}

function labelFor(dateKey: string): string {
  return localDateAt(dateKey, 12).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** Group sessions by local START date, ascending by date. */
export function groupByDay(sessions: Session[]): DayGroup[] {
  const map = new Map<string, Session[]>();
  for (const s of sessions) {
    const key = localDateKey(s.startTime);
    (map.get(key) ?? map.set(key, []).get(key)!).push(s);
  }
  const groups: DayGroup[] = [];
  for (const [date, list] of map) {
    list.sort((a, b) => a.startTime.localeCompare(b.startTime));
    let napCount = 0,
      napMinutes = 0,
      nightMinutes = 0;
    for (const s of list) {
      const mins = sessionMinutes(s);
      if (s.type === 'night') nightMinutes += mins;
      else {
        napCount++;
        napMinutes += mins;
      }
    }
    groups.push({
      date,
      label: labelFor(date),
      sessions: list,
      napCount,
      napMinutes,
      nightMinutes,
      totalMinutes: napMinutes + nightMinutes,
    });
  }
  groups.sort((a, b) => a.date.localeCompare(b.date));
  return groups;
}

// --- Chart geometry (vertical 24h timeline) ---
export const CHART_TOP_HOUR = 6; // top of the column = 6:00 local
export const CHART_SPAN_HOURS = 24; // ...through 6:00 next day

/**
 * Vertical band for a session within the column for `dateKey`, as fractions
 * [0,1] of the column height (0 = top = CHART_TOP_HOUR). Returns null if the
 * session doesn't intersect this column's window. Active sessions extend to now.
 */
export function sessionBand(
  s: Session,
  dateKey: string,
  topHour = CHART_TOP_HOUR,
  spanHours = CHART_SPAN_HOURS,
): { y0: number; y1: number } | null {
  const winStart = localDateAt(dateKey, topHour).getTime();
  const winEnd = winStart + spanHours * 3600_000;
  const startMs = Date.parse(s.startTime);
  const endMs = s.endTime ? Date.parse(s.endTime) : Date.now();
  if (endMs <= winStart || startMs >= winEnd) return null;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const span = winEnd - winStart;
  return {
    y0: clamp((Math.max(startMs, winStart) - winStart) / span),
    y1: clamp((Math.min(endMs, winEnd) - winStart) / span),
  };
}

export interface GridLine {
  frac: number;
  label: string;
}

/** Gridline positions/labels every `step` hours down the column. */
export function gridHours(topHour = CHART_TOP_HOUR, spanHours = CHART_SPAN_HOURS, step = 3): GridLine[] {
  const out: GridLine[] = [];
  for (let h = 0; h <= spanHours; h += step) {
    const hour = (topHour + h) % 24;
    out.push({ frac: h / spanHours, label: hourLabel(hour) });
  }
  return out;
}

/** Fraction down the column for "now" within `dateKey`'s window, or null. */
export function nowFraction(dateKey: string, topHour = CHART_TOP_HOUR, spanHours = CHART_SPAN_HOURS): number | null {
  const winStart = localDateAt(dateKey, topHour).getTime();
  const span = spanHours * 3600_000;
  const f = (Date.now() - winStart) / span;
  return f >= 0 && f <= 1 ? f : null;
}

function hourLabel(hour24: number): string {
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${h12}${hour24 < 12 ? 'am' : 'pm'}`;
}

/** Minutes-of-day -> "h:mm AM/PM". */
export function minutesToClock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad(mm)} ${h24 < 12 ? 'AM' : 'PM'}`;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
function localMinOfDay(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

export interface SummaryStats {
  days: number; // complete days (with a night)
  avgTotalMin: number;
  avgNightMin: number;
  avgNapMin: number;
  avgNaps: number;
  avgBedtimeMin: number | null; // median night start (local minutes-of-day)
  avgWakeMin: number | null; // median night end (local minutes-of-day)
  avgWakeWindowMin: number | null;
  longestWakeWindowMin: number | null;
}

/** Aggregate stats over the given day groups (complete days drive the averages). */
export function summarize(groups: DayGroup[]): SummaryStats {
  const complete = groups.filter((g) => g.nightMinutes > 0);

  const bedtimes: number[] = [];
  const wakes: number[] = [];
  for (const g of complete) {
    const night = g.sessions.find((s) => s.type === 'night');
    if (night) {
      bedtimes.push(localMinOfDay(night.startTime));
      if (night.endTime) wakes.push(localMinOfDay(night.endTime));
    }
  }

  // Wake windows: plausible gaps between consecutive ended sessions, globally.
  const ended = groups
    .flatMap((g) => g.sessions)
    .filter((s) => s.endTime)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const windows: number[] = [];
  for (let i = 0; i < ended.length - 1; i++) {
    const gap = (Date.parse(ended[i + 1].startTime) - Date.parse(ended[i].endTime as string)) / 60000;
    if (gap >= 20 && gap <= 360) windows.push(gap);
  }

  return {
    days: complete.length,
    avgTotalMin: Math.round(mean(complete.map((g) => g.totalMinutes))),
    avgNightMin: Math.round(mean(complete.map((g) => g.nightMinutes))),
    avgNapMin: Math.round(mean(complete.map((g) => g.napMinutes))),
    avgNaps: Math.round(mean(complete.map((g) => g.napCount)) * 10) / 10,
    avgBedtimeMin: median(bedtimes),
    avgWakeMin: median(wakes),
    avgWakeWindowMin: windows.length ? Math.round(mean(windows)) : null,
    longestWakeWindowMin: windows.length ? Math.round(Math.max(...windows)) : null,
  };
}
