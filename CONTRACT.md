# BabySleep build contract

This is the single source of truth for the parallel build. Every file must match
the interfaces here EXACTLY so independently-built modules integrate cleanly.
The repo root is `C:\projects\babysleep`. Use absolute Windows paths when writing.

Already written by hand (DO NOT recreate — read them, conform to them):
- `server/schema.sql`
- `server/src/types.ts`         (domain types — mirror in web)
- `server/src/mappers.ts`       (`rowToBaby`, `rowToSession`)
- `server/src/lib/time.ts`      (`ageInMonths`, `localHour`, `isoToSql`, `sqlToIso`, `nowSql`, `nowIso`)
- `server/src/lib/napType.ts`   (`classifySleep(startIso, endIso|null, tz, settings.targetBedtimeEarliest)`)
- `server/src/lib/wwTable.ts`   (`WW_TABLE`, `defaultWindowsForAge(ageMonths)`)
- `server/src/lib/sweetspot.ts` (`computeSweetSpot(baby, sessions, napMode, now?)`, `windowsFor`)

## Rules
- Each agent owns a DISJOINT set of files. Never edit a file another agent owns.
- No dependencies beyond the pinned lists below.
- Server is **CommonJS TypeScript** (no `"type":"module"`), run via `tsx` in dev,
  `tsc`→`node dist` in prod. Imports have NO file extensions.
- All API datetimes are ISO-8601 UTC strings with `Z`. The client converts to local.
- All money/time logic the client needs already exists server-side; the client only renders.

---

## Server

### Dependencies (server/package.json)
deps: `express@^4.19.2`, `mysql2@^3.11.0`, `cors@^2.8.5`, `dotenv@^16.4.5`, `luxon@^3.5.0`
dev:  `typescript@^5.6.2`, `tsx@^4.19.1`, `@types/express@^4.17.21`, `@types/cors@^2.8.17`, `@types/node@^22.7.0`, `@types/luxon@^3.4.2`
scripts: `"dev":"tsx watch src/index.ts"`, `"build":"tsc"`, `"start":"node dist/index.js"`

tsconfig: target `ES2021`, module `commonjs`, `moduleResolution":"node"`, `strict:true`,
`esModuleInterop:true`, `outDir":"dist"`, `rootDir":"src"`, `skipLibCheck:true`, include `src`.

.env.example:
```
PORT=4000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=babysleep
CORS_ORIGIN=*
```

### `server/src/db.ts`
Export a mysql2/promise pool created from env, configured with
`dateStrings: true`, `timezone: 'Z'`, `connectionLimit: 10`.
Also export `query<T = any>(sql: string, params?: any[]): Promise<T[]>` that runs
`pool.execute` and returns `rows as T[]`.

### `server/src/auth.ts`
- `genToken(): string` — 48+ char url-safe random (use `crypto.randomBytes`).
- `genFamilyCode(): string` — short human code, 6 chars A–Z/2–9 (no ambiguous chars).
- Express middleware `requireAuth(req,res,next)`: read `Authorization: Bearer <token>`,
  look up `devices` by token, on hit set `req.familyId = <id>` (augment the Request
  type via a local `declare global` or `(req as any)`), update `last_seen`, call next();
  on miss respond `401 {error:'unauthorized'}`.
- Helper `familyOwnsBaby(familyId, babyId): Promise<boolean>` (join babies.family_id).

### `server/src/index.ts`
Create express app: `cors({origin: process.env.CORS_ORIGIN || '*'})`, `express.json()`.
Mount routers (each default-exports an `express.Router()`):
```
app.use('/api', familyRouter)        // from './routes/family' — public (join/create)
app.use('/api/baby', requireAuth, babyRouter)      // './routes/baby'
app.use('/api/sleep', requireAuth, sleepRouter)    // './routes/sleep'
app.use('/api', requireAuth, sweetspotRouter)      // './routes/sweetspot'
```
Add `GET /api/health -> {ok:true}`. Listen on `process.env.PORT || 4000`.
A global error handler returning `500 {error:'server_error'}`.

### Routers (each `export default Router()`)

**`server/src/routes/family.ts`** (public)
- `POST /family` create: body `{ familyName?, babyName, dob, timezone, napMode }`.
  Insert family (generated code), baby, and a device. Return
  `201 { token, familyCode, baby: Baby }`. Use `rowToBaby` for the baby.
- `POST /family/join`: body `{ familyCode, deviceLabel? }`. Look up family by code
  (uppercase/trim). 404 if none. Create a device, return
  `{ token, family: { id, name }, babies: Baby[] }`.

**`server/src/routes/baby.ts`** (auth; mounted at `/api/baby`)
- `GET /:id` → `Baby` (404 if not owned by req.familyId).
- `PUT /:id` body `{ name?, dob?, timezone?, napMode?, wwOverrides?, settings? }`
  → updated `Baby`. `wwOverrides` may be `null` to clear (revert to age defaults).
  Persist wwOverrides as JSON. Validate napMode ∈ {'2','3'}.

**`server/src/routes/sleep.ts`** (auth; mounted at `/api/sleep`)
All endpoints must verify the baby belongs to req.familyId (`familyOwnsBaby`) → 403 otherwise.
- `GET /active?babyId=` → `{ active: Session | null }` (the row with end_time null).
- `GET /?babyId=&from=&to=` → `{ sessions: Session[] }`. `from`/`to` optional ISO;
  default to the last 48h. Order by start_time.
- `POST /start` body `{ babyId, startTime?, type? }`. Reject (409 `{error:'already_active'}`)
  if an active session exists. `startTime` defaults to now (use `nowSql`/`isoToSql`).
  `type`: 'nap' | 'night' | 'auto' (default 'auto' → `classifySleep` using the baby's tz +
  `settings.targetBedtimeEarliest`; end is null on start so the past-midnight rule applies on stop).
  Insert, return `201 { session: Session }`.
- `POST /:id/stop` body `{ endTime? }` → close the session (set end_time, default now).
  404 if not found / not owned; 409 if already stopped. Return `{ session: Session }`.
- `PATCH /:id` body `{ startTime?, endTime?, type? }` → `{ session: Session }`.
- `DELETE /:id` → `{ ok: true }`.
Convert incoming ISO via `isoToSql`; build responses via `rowToSession`.

**`server/src/routes/sweetspot.ts`** (auth; mounted at `/api`)
- `GET /sweetspot?babyId=&napMode=` → `SweetSpot`.
  Load baby (`rowToBaby`) — 404/403 as needed. `napMode` optional; default to the
  baby's stored napMode. Load recent sessions (last ~36h, `rowToSession`) and return
  `computeSweetSpot(baby, sessions, napMode)` (the optional 4th arg `now` defaults to
  the live clock; the predictor is time-aware — it pivots a missed nap to bedtime).

---

## Web

### Dependencies (web/package.json)
deps: `react@^18.3.1`, `react-dom@^18.3.1`, `react-router-dom@^6.26.2`, `@tanstack/react-query@^5.59.0`
dev:  `vite@^5.4.8`, `@vitejs/plugin-react@^4.3.2`, `vite-plugin-pwa@^0.20.5`, `typescript@^5.6.2`, `@types/react@^18.3.10`, `@types/react-dom@^18.3.0`
scripts: `"dev":"vite"`, `"build":"tsc && vite build"`, `"preview":"vite preview"`

tsconfig: target `ES2020`, `lib:["ES2020","DOM","DOM.Iterable"]`, `jsx:"react-jsx"`,
module `ESNext`, `moduleResolution":"bundler"`, `strict:true`, `noEmit:true`, `skipLibCheck:true`.
Add a `tsconfig.node.json` for vite.config.

vite.config.ts: `@vitejs/plugin-react` + `VitePWA({ registerType:'autoUpdate', manifest:{...} })`.
Manifest: name "BabySleep", short_name "BabySleep", theme_color `#0c1a2b`,
background_color `#0c1a2b`, display "standalone", start_url "/", icons referencing
`/icon.svg` (create `web/public/icon.svg`: a simple moon/teardrop, the brand colors).

.env.example: `VITE_API_URL=http://localhost:4000`

### Theme (define in `web/src/index.css` as CSS variables on `:root`)
```
--bg:#0c1a2b; --card:#14283d; --card-2:#1b3450;
--cyan:#28c6e6; --green:#a8d84a; --lightblue:#bfeaf7;
--text:#f2f7fb; --muted:#7e96ab; --danger:#ef5a78; --radius:18px;
```
Mobile-first, max-width ~480px centered column, dark background. Components should
use these variables (inline styles or own class names — keep class names component-prefixed
to avoid collisions). Big tap targets.

### `web/src/api/types.ts`
Re-declare the SAME types as `server/src/types.ts`: `NapMode`, `SleepType`,
`WwOverrides`, `Baby`, `Session`, `SweetSpotStatus`, `SweetSpot`.

### `web/src/api/client.ts`
- `export const API_URL = import.meta.env.VITE_API_URL || ''`
- localStorage helpers: `getToken/setToken/clearToken`, `getBabyId/setBabyId(number)`,
  `getFamilyCode/setFamilyCode` (all string|number|null).
- `class ApiError extends Error { status:number }`
- `apiFetch<T>(path:string, opts?:{method?,body?,auth?:boolean}):Promise<T>` —
  prefixes `API_URL`, sets JSON headers, adds `Authorization: Bearer <token>` when a
  token exists (unless `auth:false`), throws `ApiError` on non-2xx, returns parsed JSON.

### `web/src/api/hooks.ts` (TanStack Query)
Export `queryKeys` plus these hooks (names + return shapes are contractual):
- `useCreateFamily()` → mutation; input `{familyName?,babyName,dob,timezone,napMode}`;
  on success store token + babyId + familyCode. Returns `{token,familyCode,baby}`.
- `useJoinFamily()` → mutation; input `{familyCode,deviceLabel?}`; on success store
  token + first baby's id + familyCode. Returns `{token,family,babies}`.
- `useBaby(babyId:number)` → query → `Baby`.
- `useUpdateBaby(babyId:number)` → mutation; input partial baby fields; invalidates baby + sweetspot.
- `useActiveSession(babyId:number)` → query → `{active:Session|null}`, `refetchInterval: 15000`.
- `useTodaySessions(babyId:number)` → query → `Session[]` (fetch last 48h via `/api/sleep`).
- `useSweetSpot(babyId:number, napMode:NapMode)` → query → `SweetSpot`, `refetchInterval: 15000`.
- `useStartSleep(babyId:number)` → mutation; input `{type?}`; invalidates active+sweetspot+today.
- `useStopSleep(babyId:number)` → mutation; input `{id:number}`; invalidates active+sweetspot+today.

### `web/src/lib/format.ts`
- `formatClock(iso:string):string` → local "9:15 AM".
- `formatDuration(minutes:number):string` → "10h 16m" / "45m".
- `formatElapsed(ms:number):string` → "00:04:01" (H:MM:SS, hours optional after 1h).
- `formatRelative(iso:string):string` → "2h 11m ago".

### `web/src/hooks/useElapsed.ts`
`useElapsed(startIso:string|null):number` → returns ms elapsed since start, ticking
every 1s via setInterval (cleared on unmount); 0 when null.

### `web/src/main.tsx`
React root with `QueryClientProvider` (a `QueryClient`) and `BrowserRouter`. Render `<App/>`.
Import `./index.css`.

### `web/src/App.tsx`
Routing/gate:
- If `!getToken() || !getBabyId()` → render `<Onboarding/>` for all routes.
- Else routes: `/` → `<Home/>`, `/settings` → `<Settings/>`. Use the stored babyId.
Keep it a centered max-width column.

### `web/src/screens/Onboarding.tsx`
Two modes (toggle): **Create** and **Join**.
- Create form: baby name, DOB (date input), napMode (2/3 toggle, default 3),
  timezone (default `Intl.DateTimeFormat().resolvedOptions().timeZone`). Calls `useCreateFamily`.
  On success show the generated family code prominently ("share this with your partner"),
  then navigate to `/`.
- Join form: family code input + optional device label. Calls `useJoinFamily`, navigate to `/`.
Show ApiError messages inline.

### `web/src/screens/Home.tsx`
Layout top→bottom:
1. Header: baby name + a gear link to `/settings`.
2. `<SweetSpotBanner babyId napMode/>`.
3. `<NapModeToggle value={napMode} onChange/>` (napMode is local UI state seeded from baby.napMode;
   changing it also calls `useUpdateBaby` to persist).
4. `<SleepTimerCard babyId/>`.
5. Today total: sum of today's session durations via `useTodaySessions` → `formatDuration`.
Uses `useBaby(babyId)` for name + napMode seed.

### `web/src/components/SleepTimerCard.tsx`
The hero card. Uses `useActiveSession(babyId)`:
- If active: show "Asleep" + a live ticking elapsed (`useElapsed(active.startTime)` + `formatElapsed`),
  the start time, and a big **Wake up** (stop) button → `useStopSleep`.
- If not active: show "Awake", "<relative> ago • last <duration>" from the most recent ended
  session (via `useTodaySessions`), and a big **Fell asleep** (start) button → `useStartSleep`.
Optimistic, disable button while pending. Cyan when asleep, card color when awake.

### `web/src/components/SweetSpotBanner.tsx`
Uses `useSweetSpot(babyId, napMode)`:
- status 'predict': "Nap time near 9:15 AM" or "Bedtime near 7:30 PM" (from nextType +
  formatClock(predictedTime)); subtle note like "in 1h 20m" / "overdue".
- 'sleeping': show message ("Napping" / "Asleep for the night").
- 'no_data': show message.
Branded SweetSpot pill styling (green/cyan accent).

### `web/src/components/NapModeToggle.tsx`
Segmented control: "2-nap day" | "3-nap day". Controlled via `value`/`onChange(NapMode)`.

### `web/src/screens/Settings.tsx`
Uses `useBaby` + `useUpdateBaby`. Edit: name, DOB, timezone, napMode, bedtime earliest/latest,
and a wake-window editor (numeric minute inputs for the active schedule; prefill from
`baby.wwOverrides ?? defaults`; a "reset to age defaults" sets wwOverrides=null). Show the
family code with a copy button. A "Sign out this device" → clearToken + reload.
A back link to `/`.
