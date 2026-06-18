# Phase D contract — Reports (Week chart, Day/List/Summary, history editing)

Repo root `C:/projects/babysleep`. Build to match EXACTLY so parts integrate.
Theme vars (web/src/index.css :root): --bg #0c1a2b, --card #14283d, --card-2 #1b3450,
--cyan #28c6e6 (NIGHT sleep), --lightblue #bfeaf7 (NAPS), --green #a8d84a (accent/now),
--text, --muted #7e96ab, --danger, --radius 18px.

## Already provided (DO NOT recreate — import and use):
- `web/src/lib/reports.ts`:
  - types `DayGroup { date, label, sessions, napCount, napMinutes, nightMinutes, totalMinutes }`,
    `SummaryStats { days, avgTotalMin, avgNightMin, avgNapMin, avgNaps, avgBedtimeMin, avgWakeMin, avgWakeWindowMin, longestWakeWindowMin }`.
  - `groupByDay(sessions): DayGroup[]` (ascending by date), `summarize(groups): SummaryStats`, `sessionMinutes(s)`.
  - chart: `CHART_TOP_HOUR` (6), `CHART_SPAN_HOURS` (24), `sessionBand(s, dateKey): {y0,y1}|null` (fractions 0..1 of column height, 0=top; null if outside), `gridHours(): {frac,label}[]`, `nowFraction(dateKey): number|null`, `localDateKey(iso)`, `minutesToClock(min)`.
- `web/src/api/hooks.ts`: `useSessionsRange(babyId, fromIso, toIso): UseQueryResult<Session[]>`; plus existing `useUpdateSleep/useDeleteSleep/useAddSleep` (used via SleepEditSheet).
- `web/src/components/SleepEditSheet.tsx` (Phase C): props `{ babyId, mode:'add'|'edit', session?, defaultType?, onClose }`.
- `web/src/lib/format.ts`: `formatClock(iso)`, `formatDuration(min)`, `formatRelative(iso)`.
- types in `web/src/api/types.ts` (Session, SleepType, etc.).

Each file below owned by ONE agent. No new deps. Mobile-first, dark theme.

## CHART agent — `web/src/components/WeekChart.tsx` + `web/src/components/DayTimeline.tsx` (NEW)
Render the vertical 24h timeline as an SVG (or absolutely-positioned divs) using `sessionBand`.
NAP blocks fill --lightblue, NIGHT blocks fill --cyan. Use `gridHours()` for horizontal
gridlines + left-edge hour labels (--muted, small). Use `nowFraction(dateKey)` to draw a
thin --green horizontal "now" line when not null.

`WeekChart` props `{ dateKeys: string[]; groupsByDate: Record<string, DayGroup>; selectedDate?: string; onSelectDay?: (date:string)=>void }`:
- One column per dateKey (left→right). Column header = weekday + day-of-month (derive from the group label or the dateKey). The `selectedDate` column gets a subtle --green highlight (bg tint or border); clicking a column calls `onSelectDay(dateKey)`.
- For each session in `groupsByDate[dateKey]?.sessions`, compute `sessionBand(s, dateKey)`; skip null; draw a rounded block from y0→y1 (as fraction of column body height), colored by type. Column body height ~ 360px.
- Hour labels only on the far-left axis, aligned to the gridline fractions.

`DayTimeline` props `{ dateKey: string; group?: DayGroup; onSelectSession?: (s:Session)=>void }`:
- Full-width single column (taller, e.g. 460px) for one day. Same banding/colors/gridlines/now-line.
- Each block is clickable → `onSelectSession(s)`; show the session's clock range + duration as a small label next to/inside the block (formatClock + formatDuration via sessionMinutes).
- If no group/empty, show a muted "No sleep logged".

## LISTSUM agent — `web/src/components/SleepList.tsx` + `web/src/components/SummaryView.tsx` (NEW)
`SleepList` props `{ groups: DayGroup[]; onEdit: (s:Session)=>void }`:
- Render newest day first (reverse the ascending groups). For each day: a `.list-day-header`
  (label + day total via formatDuration(totalMinutes)), then each session as a `.list-row`:
  a moon/💤 glyph, the clock range `${formatClock(start)} – ${end?formatClock(end):'…'}`,
  and the duration (formatDuration(sessionMinutes(s))); night rows tinted --cyan, naps --lightblue (a small left accent). Whole row is a button → `onEdit(s)`.
- Empty → muted "No sleeps in this range".

`SummaryView` props `{ stats: SummaryStats; rangeLabel: string }`:
- A `.stat-grid` of `.stat-card`s: Avg total sleep, Avg night, Avg day naps, Avg # naps,
  Avg bedtime (minutesToClock(avgBedtimeMin)), Avg wake (minutesToClock(avgWakeMin)),
  Avg wake window, Longest wake window. Use formatDuration for minute durations; show "—"
  when a value is null/0. Header line shows `rangeLabel` and `stats.days days`.

## SCREEN agent — `web/src/screens/Reports.tsx` + `web/src/components/BottomNav.tsx` (NEW) + edits to `web/src/App.tsx` and `web/src/index.css`
`Reports.tsx` (default export):
- babyId from `getBabyId()` (../api/client).
- State: `view: 'week'|'day'|'list'|'summary'` (default 'week'); `anchor: Date` (default today, local); `sheet: null | {mode:'add'|'edit', session?:Session}`.
- Compute fetch range from view+anchor (local): week = 7 days ending anchor; day = anchor; list/summary = 30 days ending anchor. from = startOfDay(rangeStartDay) ISO; to = (anchor + 1 day at 06:00) ISO. Call `useSessionsRange(babyId, fromIso, toIso)`.
- `const groups = groupByDay(sessions ?? [])`; build `groupsByDate` map and, for week, the 7 `dateKeys` (even empty days); `selectedDate` = localDateKey(anchor).
- Tabs row (`.report-tabs`, segmented) to switch view. A `.report-nav` row with ‹ / › to move anchor by ±7 days (week/summary/list) or ±1 day (day) and a label of the current range; don't allow navigating into the future past today.
- Render: week→`<WeekChart>` (onSelectDay sets anchor to that day AND switches view to 'day'); day→`<DayTimeline>` (onSelectSession opens edit sheet); list→`<SleepList onEdit=>` (opens edit sheet); summary→`<SummaryView stats={summarize(groups)} rangeLabel=...>`.
- An "＋ Add sleep" button (`.btn-ghost`) opens `{mode:'add'}`. Render `<SleepEditSheet>` when `sheet` set (onClose=()=>setSheet(null)).
- Loading/empty states are friendly.

`BottomNav.tsx` (default export): fixed bottom bar, three links via react-router `Link` + `useLocation` for active state: Home `/` (🌙 "Home"), Reports `/reports` (📊 "Reports"), Settings `/settings` (⚙︎ "Settings"). Active link colored --cyan, others --muted. Use class `.bottom-nav`.

`App.tsx` (edit): import Reports + BottomNav. Add `<Route path="/reports" element={<Reports/>} />`. Render `<BottomNav/>` INSIDE the onboarded `.app-shell`, after `<Routes>`. Keep the onboarding gate unchanged.

`index.css` (edit — ADD a Phase D block, remove nothing): 
- `.app-shell` add `padding-bottom` room for the nav (≈ 84px + safe-area) — add a rule `.app-shell { padding-bottom: calc(88px + env(safe-area-inset-bottom)); }` (override is fine).
- `.bottom-nav` (fixed, left/right 0, bottom 0, height ~64px, max-width 480px centered via margin auto, background var(--card), flex space-around, border-top 1px solid var(--card-2), z-index 40, padding for safe-area) and `.bottom-nav a` (flex column, center, font 0.7rem, gap 2px).
- `.report-tabs` (segmented look) , `.report-nav` (flex space-between, center), `.list-day-header` (muted, small caps, margin), `.list-row` (flex, gap, full width button look, text-align left, background var(--card), radius, padding, left accent border), `.stat-grid` (2-col grid, gap), `.stat-card` (var(--card-2), radius, padding; big value + small muted label), `.chart-wrap` (overflow-x auto for the week columns).
