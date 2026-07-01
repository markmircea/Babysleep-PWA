# Phase C contract — circular timer UI + manual/editable times

Repo root `C:/projects/babysleep`. Build each file to match EXACTLY so the parts
integrate. Use the existing theme CSS variables (see web/src/index.css `:root`):
--bg #0c1a2b, --card #14283d, --card-2 #1b3450, --cyan #28c6e6, --green #a8d84a,
--lightblue #bfeaf7, --text, --muted #7e96ab, --danger #ef5a78, --radius 18px.

Types live in web/src/api/types.ts (Baby, Session, SweetSpot, NapMode, SleepType).
SweetSpot now has: predictedTime (the PUT-DOWN time), asleepTime (expected onset),
windowMinutes, settlingMinutes, nextType, napsToday, source, note, status, message.
Each file below is owned by ONE agent — never edit a file you don't own.

## Rules
- No new dependencies. React 18 + TanStack Query v5 + react-router-dom already present.
- All datetimes crossing the API are ISO-8601 UTC; the UI renders local.
- Keep it mobile-first, big tap targets, dark theme.

---

## SERVER — `server/src/routes/sleep.ts` (agent: SRV)
This file already exists with a `wrap()` async helper, `loadOwnedBaby`,
`familyOwnsBaby`, `getSessionRow`, `classifySleep`, `isoToSql`, `rowToSession`.
ADD one route (default export Router already there):
- `POST /manual` body `{ babyId, startTime, endTime, type? }` (auth; mounted at /api/sleep).
  - 403 if baby not owned. 400 `{error:'invalid_range'}` if endTime <= startTime.
  - type 'nap'|'night' used as-is; 'auto'/absent → `classifySleep(startTime, endTime, baby.timezone, baby.settings.targetBedtimeEarliest)`.
  - Insert a COMPLETED session (start + end). Return `201 { session: Session }` via rowToSession.
Wrap the handler in `wrap(...)` like the others. Do not change other routes.

## WEB DATA — `web/src/api/hooks.ts` AND `web/src/lib/format.ts` (agent: DATA)
hooks.ts — keep all existing hooks; CHANGE/ADD:
- `useStartSleep(babyId)` input becomes `{ type?: SleepType; startTime?: string }` (pass startTime through to POST body).
- `useStopSleep(babyId)` input becomes `{ id: number; endTime?: string }` (pass endTime in POST body).
- ADD `useUpdateSleep(babyId)` → `useMutation<{session:Session},Error,{ id:number; startTime?:string; endTime?:string|null; type?:SleepType }>`; PATCH `/api/sleep/:id`; onSuccess invalidate activeSession, todaySessions, ['sweetSpot', babyId].
- ADD `useDeleteSleep(babyId)` → input `{ id:number }`; DELETE `/api/sleep/:id`; same invalidations.
- ADD `useAddSleep(babyId)` → input `{ startTime:string; endTime:string; type?:SleepType|'auto' }`; POST `/api/sleep/manual` body `{ babyId, ...input }`; same invalidations.
format.ts — keep existing; ADD:
- `toLocalInputValue(iso: string): string` → "YYYY-MM-DDTHH:mm" in LOCAL time (for `<input type="datetime-local">`). Use local getters, zero-padded.
- `fromLocalInputValue(local: string): string` → ISO-8601 UTC. (`new Date(local).toISOString()` — a datetime-local string parses as local.)

## WEB — `web/src/components/SleepEditSheet.tsx` (agent: SHEET) [NEW]
Props: `{ babyId:number; mode:'add'|'edit'; session?:Session; defaultType?:SleepType; onClose:()=>void }`.
A centered modal overlay using classes `bs-modal-overlay` (full-screen dim backdrop) and `bs-modal` (the card) — these classes are added to index.css by the TIMER agent; just use them.
- Fields: Start (`<input type="datetime-local">`), End (`<input type="datetime-local">`), Type (segmented nap/night using existing `.segmented` classes).
- Convert with `toLocalInputValue`/`fromLocalInputValue` from ../lib/format.
- mode 'add': defaults Start = now-60min, End = now (use toLocalInputValue(new Date(...).toISOString())); type default = defaultType ?? 'nap'. Save → `useAddSleep`. Validate end>start, else inline error.
- mode 'edit': prefill from `session` (end may be empty if session is active/running — allow saving start-only via PATCH; if End empty, send endTime omitted). Save → `useUpdateSleep({id, ...})`. Show a Delete button (`.btn-danger`) → `useDeleteSleep({id})`.
- Buttons row: Cancel (`.btn-ghost`, calls onClose), Save (`.btn-primary`). Disable while pending; call onClose() on success. Surface ApiError message inline (`.error`).
- Clicking the overlay backdrop (not the card) calls onClose.

## WEB — `web/src/components/SleepTimerCircle.tsx` (agent: TIMER) [NEW] + edits to `web/src/index.css`
Props `{ babyId:number }`. The hero timer, matching the "Add sleep" screenshot.
Uses useActiveSession, useTodaySessions, useStartSleep, useStopSleep from ../api/hooks,
useElapsed from ../hooks/useElapsed, formatClock/formatElapsed/formatDuration/formatRelative
from ../lib/format, and renders `SleepEditSheet` (../components/SleepEditSheet) for editing.
Local state: `{ sheet: null | {mode:'add'|'edit', session?:Session} }`.

Layout (vertical, centered):
- RUNNING (active session present):
  - A tappable line: `Start time · {formatClock(active.startTime)}` → opens sheet {mode:'edit', session:active} (lets them fix the start even mid-sleep).
  - Big time display `bs-timer-time` showing `formatElapsed(useElapsed(active.startTime))` with small HOURS/MIN/SEC `bs-timer-units` caption (you may show H:MM:SS).
  - The circular button `bs-timer-circle running` (cyan fill) containing a ■ STOP glyph + "STOP". onClick → stop.mutate({id:active.id}). Disabled while pending.
  - Small caption: `{active.type==='night'?'Night sleep':'Nap'}`.
- AWAKE (no active session):
  - Big `bs-timer-time` showing `0:00:00` (muted).
  - The circular button `bs-timer-circle` (card-2 bg, green ► glyph) + "START". onClick → start.mutate({}). Disabled while pending.
  - Last-sleep summary line from the most recently ended session: `{formatRelative(end)} • last {formatDuration(durationMinutes)}` or "No sleep logged yet".
  - A `.btn-ghost` "＋ Add past sleep" → opens sheet {mode:'add'}.
- Render `<SleepEditSheet>` when `sheet` is set (pass babyId, mode, session, onClose=()=>setSheet(null)).

index.css — ADD a Phase C block (do not remove existing rules) with:
- `.bs-timer` (column, centered, gap), `.bs-timer-time` (~2.6rem, 800, tabular-nums), `.bs-timer-units` (muted, small, letter-spaced).
- `.bs-timer-circle` — ~240px round button, grid-centered content, font scaled; base = var(--card-2) with a 2px dashed var(--muted) ring (use outline/box-shadow or border). `.bs-timer-circle.running` = var(--cyan) bg, var(--bg) text, with a subtle pulse `@keyframes bs-pulse`.
- `.bs-modal-overlay` — fixed inset 0, dim background (rgba(0,0,0,.55)), flex centered, z-index 50, padding. `.bs-modal` — var(--card), radius, padding, width min(420px, 92vw), max-height 90vh, overflow auto.

## WEB — `web/src/components/SweetSpotBanner.tsx` (agent: BANNER) [rewrite]
Same props `{ babyId, napMode }`, same outer `.card .sweetspot-banner` styling + left accent.
- status 'predict': title `${nextType==='night'?'Bedtime':'Nap time'} near ${formatClock(predictedTime)}` (this is the put-DOWN time). accent = night?--lightblue:--green.
  - subtitle line: `asleep ~${formatClock(asleepTime)}` + relative note for predictedTime ("in 1h 20m"/"now"/"overdue") joined with " • ".
  - if `note`, a third small muted line with the note (capitalize first letter).
- status 'sleeping': accent --cyan, title = message.
- status 'no_data': accent --muted, title = message.
- loading/error: friendly placeholder.

## WEB — `web/src/screens/Home.tsx` (agent: HOME) [edit]
Replace the `SleepTimerCard` import and `<SleepTimerCard babyId={babyId} />` usage with
`SleepTimerCircle` (../components/SleepTimerCircle) `<SleepTimerCircle babyId={babyId} />`.
Leave header, SweetSpotBanner, NapModeToggle, and the "Sleep today" card unchanged.
