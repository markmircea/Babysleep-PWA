# BabySleep 🌙

A private, installable baby sleep tracker for one family. One-tap sleep timer
(start when she falls asleep, stop when she wakes), automatic nap vs. night
detection, and a **SweetSpot** prediction for the next nap/bedtime based on
age-appropriate wake windows anchored to her real wake time. Syncs across phones
via your own Node + MySQL backend.

## Stack
- **web/** — React + TypeScript + Vite, installable PWA, TanStack Query, React Router.
- **server/** — Node + Express + mysql2, TypeScript.
- **MySQL** — source of truth; phones poll it so the live timer stays in sync.
- **Auth** — shared *family code*; each device stores a bearer token.

## Project layout
```
babysleep/
├─ CONTRACT.md          # API + module contract (build reference)
├─ server/
│  ├─ schema.sql        # MySQL tables
│  ├─ .env.example
│  └─ src/
│     ├─ index.ts       # express app + route mounts
│     ├─ db.ts          # mysql2 pool (dateStrings:true, UTC)
│     ├─ auth.ts        # bearer-token middleware
│     ├─ types.ts       # domain types
│     ├─ mappers.ts     # row -> API shape
│     ├─ lib/           # time, napType, wwTable, sweetspot (the brain)
│     └─ routes/        # family, baby, sleep, sweetspot
└─ web/
   └─ src/
      ├─ api/           # client + types + react-query hooks
      ├─ screens/       # Onboarding, Home, Settings
      ├─ components/    # SleepTimerCard, SweetSpotBanner, NapModeToggle
      └─ hooks/         # useElapsed
```

## Setup

### 1. Database
```sql
CREATE DATABASE babysleep CHARACTER SET utf8mb4;
-- then load the schema:
-- mysql -u <user> -p babysleep < server/schema.sql
```

### 2. Server
```bash
cd server
cp .env.example .env      # fill in DB_* credentials
npm install
npm run dev               # http://localhost:4000
```

### 3. Web
```bash
cd web
cp .env.example .env      # set VITE_API_URL (e.g. http://localhost:4000)
npm install
npm run dev               # http://localhost:5173
```

On first run the app shows onboarding: **create a family** (enter baby name +
DOB, a family code is generated) or **join** with an existing family code.

## SweetSpot
`nextSleepTime = lastWakeTime + wakeWindow[slot]`, where `slot` = naps already
completed since this morning's wake, and `wakeWindow` is an age- and
schedule-based table (`server/src/lib/wwTable.ts`), editable per baby in Settings.

## Deploy notes
- Build server: `npm run build` → `node dist/index.js` (run under pm2/systemd).
- Build web: `npm run build` → serve `web/dist` as static files.
- Either reverse-proxy `/api` to the Node server (same origin, no CORS) or set
  `CORS_ORIGIN` on the server and `VITE_API_URL` on the web build.

## Roadmap (v2)
Week timeline chart + Day/List/Summary reports · full history editing UI ·
SweetSpot push notifications · multiple babies · offline write queue.
