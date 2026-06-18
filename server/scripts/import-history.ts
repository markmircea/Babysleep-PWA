/**
 * Canonical setup + import for Evie's history.
 *  - ensures DB + schema (+ settings column)
 *  - targets the REAL family (the one whose device is labeled "Mark"); falls back
 *    to an existing Bucharest "Evie", else creates family EVIE01 on a clean DB
 *  - seeds target bedtime from her real median night-start
 *  - wipes that baby's sessions and imports evie-history.json (UTC, classified by duration)
 *  - removes stray test families (TestBaby, and an EVIE01 that isn't the target)
 *  - prints the learned model + the current SweetSpot
 * Run from server/:  npx tsx scripts/import-history.ts
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import mysql from 'mysql2/promise';
import { DateTime } from 'luxon';
import { rowToBaby, rowToSession } from '../src/mappers';
import { computeSweetSpot } from '../src/lib/sweetspot';
import { derivePersonalModel } from '../src/lib/history';
import { DEFAULT_SETTINGS } from '../src/types';

const DB = process.env.DB_NAME || 'babysleep';
const fmtMin = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`;

async function main() {
  const data = JSON.parse(readFileSync(join(__dirname, 'evie-history.json'), 'utf8'));
  const tz: string = data.timezone;
  const schema = readFileSync(join(__dirname, '..', 'schema.sql'), 'utf8');

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
    dateStrings: true,
    timezone: 'Z',
  });

  // 1) DB + schema (+ settings column if a pre-existing table lacks it).
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB}\` DEFAULT CHARACTER SET utf8mb4; USE \`${DB}\`;`);
  await conn.query(schema);
  const [cols] = await conn.query<any[]>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME='babies' AND COLUMN_NAME='settings'`, [DB]);
  if (cols.length === 0) await conn.query('ALTER TABLE babies ADD COLUMN settings JSON NULL AFTER ww_overrides');

  // 2) Convert + classify sessions; gather night-start minutes.
  const rows: { startSql: string; endSql: string; type: 'nap' | 'night' }[] = [];
  const nightStartMins: number[] = [];
  let naps = 0, nights = 0;
  for (const e of data.sessions) {
    const startLocal = DateTime.fromISO(`${e.d}T${e.s}`, { zone: tz });
    let endLocal = DateTime.fromISO(`${e.d}T${e.e}`, { zone: tz });
    if (endLocal.toMillis() <= startLocal.toMillis()) endLocal = endLocal.plus({ days: 1 });
    const dur = endLocal.diff(startLocal, 'minutes').minutes;
    const type: 'nap' | 'night' = dur >= 300 ? 'night' : 'nap';
    if (type === 'night') { nights++; nightStartMins.push(startLocal.hour * 60 + startLocal.minute); } else naps++;
    rows.push({
      startSql: startLocal.toUTC().toFormat('yyyy-LL-dd HH:mm:ss'),
      endSql: endLocal.toUTC().toFormat('yyyy-LL-dd HH:mm:ss'),
      type,
    });
  }
  const ns = [...nightStartMins].sort((a, b) => a - b);
  const medianNS = ns[Math.floor(ns.length / 2)];
  const settings = {
    ...DEFAULT_SETTINGS,
    targetBedtimeEarliest: fmtMin(Math.max(0, medianNS - 45)),
    targetBedtimeLatest: fmtMin(medianNS + 45),
  };

  // 3) Resolve the target baby: real "Mark" family -> existing Bucharest Evie -> create EVIE01.
  let babyId: number;
  const [mark] = await conn.query<any[]>(
    `SELECT b.id FROM babies b JOIN devices d ON d.family_id=b.family_id
     WHERE d.label='Mark' AND b.name='Evie' ORDER BY b.id LIMIT 1`);
  const [evie] = await conn.query<any[]>(
    `SELECT id FROM babies WHERE name='Evie' AND timezone=? ORDER BY id LIMIT 1`, [tz]);
  if (mark.length) {
    babyId = mark[0].id;
  } else if (evie.length) {
    babyId = evie[0].id;
  } else {
    const [fr] = await conn.query<any>('INSERT INTO families (name, family_code) VALUES (?, ?)', ['Evie family', 'EVIE01']);
    const [br] = await conn.query<any>(
      'INSERT INTO babies (family_id, name, dob, timezone, nap_mode, settings, evening_threshold_hour) VALUES (?,?,?,?,?,?,?)',
      [(fr as any).insertId, 'Evie', '2025-11-02', tz, '3', JSON.stringify(settings), 19]);
    babyId = (br as any).insertId;
  }
  await conn.query(
    'UPDATE babies SET dob=?, timezone=?, nap_mode=?, settings=?, evening_threshold_hour=? WHERE id=?',
    ['2025-11-02', tz, '3', JSON.stringify(settings), 19, babyId]);

  const [targetFam] = await conn.query<any[]>('SELECT family_id FROM babies WHERE id=?', [babyId]);
  const targetFamilyId = targetFam[0].family_id;

  // 4) Wipe + insert sessions (removes the 2s junk test row too).
  await conn.query('DELETE FROM sleep_sessions WHERE baby_id=?', [babyId]);
  for (const r of rows)
    await conn.query(
      'INSERT INTO sleep_sessions (baby_id, start_time, end_time, type, source_device) VALUES (?,?,?,?,?)',
      [babyId, r.startSql, r.endSql, r.type, 'import']);

  // 5) Remove stray test data: TestBaby family + an EVIE01 family that isn't the target.
  const [strayFams] = await conn.query<any[]>(
    `SELECT DISTINCT f.id FROM families f LEFT JOIN babies b ON b.family_id=f.id
     WHERE (b.name='TestBaby' OR f.family_code='EVIE01') AND f.id<>?`, [targetFamilyId]);
  for (const f of strayFams) await conn.query('DELETE FROM families WHERE id=?', [f.id]);

  // 6) Report.
  const [fam] = await conn.query<any[]>('SELECT family_code FROM families WHERE id=?', [targetFamilyId]);
  console.log(`\n=== IMPORT DONE ===`);
  console.log(`target family_code: ${fam[0].family_code} (id ${targetFamilyId})  babyId: ${babyId}  tz: ${tz}`);
  console.log(`imported ${rows.length} sessions (${nights} nights, ${naps} naps)`);
  console.log(`removed ${strayFams.length} stray test ${strayFams.length === 1 ? 'family' : 'families'}`);
  console.log(`seeded target bedtime: ${settings.targetBedtimeEarliest}–${settings.targetBedtimeLatest} (median night start ${fmtMin(medianNS)})`);

  const [bRows] = await conn.query<any[]>('SELECT * FROM babies WHERE id=?', [babyId]);
  const baby = rowToBaby(bRows[0]);
  const [sRows] = await conn.query<any[]>('SELECT * FROM sleep_sessions WHERE baby_id=? ORDER BY start_time', [babyId]);
  const sessions = sRows.map(rowToSession);

  const pm = derivePersonalModel(sessions, tz, baby.settings, '3');
  console.log(`\n=== LEARNED MODEL (${pm.daysAnalyzed} days) ===`);
  console.log(`napsPerDay median: ${pm.napsPerDay}   typical bedtime: ${pm.typicalBedtimeLocalMin != null ? fmtMin(pm.typicalBedtimeLocalMin) : 'n/a'}`);
  const labels = ['→nap1', '→nap2', '→nap3', '→bedtime'];
  pm.perSlotWindows.forEach((w, i) =>
    console.log(`  slot ${i} ${labels[i]}: ${w != null ? Math.round(w) + 'm' : 'n/a'} (${pm.samplesPerSlot[i]} samples)`));

  const ss = computeSweetSpot(baby, sessions, '3');
  const loc = (iso?: string) => iso ? DateTime.fromISO(iso, { zone: 'utc' }).setZone(tz).toFormat('h:mm a') : '—';
  console.log(`\n=== SWEETSPOT (state = last imported session) ===`);
  console.log(`last wake ${loc(ss.basedOnWake)}, napsToday ${ss.napsToday} -> ${ss.nextType} near ${loc(ss.predictedTime)} (win ${ss.windowMinutes}m, ${ss.source})`);
  if (ss.note) console.log(`note: ${ss.note}`);

  await conn.end();
}
main().catch((e) => { console.error('IMPORT FAILED:', e); process.exit(1); });
