import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../db';
import { familyOwnsBaby } from '../auth';
import { rowToBaby, rowToSession } from '../mappers';
import { classifySleep } from '../lib/napType';
import { isoToSql, nowSql, sqlToIso } from '../lib/time';
import { Baby, SleepType } from '../types';

const router = Router();

/** Forward rejected promises from async handlers to the global error handler
 *  (Express 4 does not do this automatically). */
type AsyncHandler = (req: Request, res: Response) => Promise<void>;
const wrap =
  (fn: AsyncHandler) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

/** Fetch a single sleep_sessions row by id, or null. */
async function getSessionRow(id: number): Promise<any | null> {
  const rows = await query<any>('SELECT * FROM sleep_sessions WHERE id = ? LIMIT 1', [id]);
  return rows.length > 0 ? rows[0] : null;
}

/** Load a Baby owned by the family, or null. */
async function loadOwnedBaby(familyId: number, babyId: number): Promise<Baby | null> {
  const rows = await query<any>(
    'SELECT * FROM babies WHERE id = ? AND family_id = ? LIMIT 1',
    [babyId, familyId],
  );
  return rows.length > 0 ? rowToBaby(rows[0]) : null;
}

const VALID_TYPES: SleepType[] = ['nap', 'night'];

/** GET /active?babyId= -> { active: Session | null } */
router.get(
  '/active',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const babyId = Number(req.query.babyId);
    if (!babyId || !(await familyOwnsBaby(familyId, babyId))) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const rows = await query<any>(
      'SELECT * FROM sleep_sessions WHERE baby_id = ? AND end_time IS NULL ORDER BY start_time DESC LIMIT 1',
      [babyId],
    );
    res.json({ active: rows.length > 0 ? rowToSession(rows[0]) : null });
  }),
);

/** GET /?babyId=&from=&to= -> { sessions: Session[] } (defaults to last 48h) */
router.get(
  '/',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const babyId = Number(req.query.babyId);
    if (!babyId || !(await familyOwnsBaby(familyId, babyId))) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const fromIso = typeof req.query.from === 'string' ? req.query.from : null;
    const toIso = typeof req.query.to === 'string' ? req.query.to : null;
    const fromSql = fromIso
      ? isoToSql(fromIso)
      : isoToSql(new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString());
    const toSql = toIso ? isoToSql(toIso) : nowSql();

    const rows = await query<any>(
      'SELECT * FROM sleep_sessions WHERE baby_id = ? AND start_time >= ? AND start_time <= ? ORDER BY start_time',
      [babyId, fromSql, toSql],
    );
    res.json({ sessions: rows.map(rowToSession) });
  }),
);

/** POST /start { babyId, startTime?, type? } -> 201 { session: Session } */
router.post(
  '/start',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const babyId = Number(req.body?.babyId);
    if (!babyId) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const baby = await loadOwnedBaby(familyId, babyId);
    if (!baby) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const existing = await query<any>(
      'SELECT id FROM sleep_sessions WHERE baby_id = ? AND end_time IS NULL LIMIT 1',
      [babyId],
    );
    if (existing.length > 0) {
      res.status(409).json({ error: 'already_active' });
      return;
    }

    const startSql = req.body?.startTime ? isoToSql(req.body.startTime) : nowSql();
    const startIso = req.body?.startTime
      ? req.body.startTime
      : new Date(`${startSql.replace(' ', 'T')}Z`).toISOString();

    const requested = req.body?.type;
    let type: SleepType;
    if (requested === 'nap' || requested === 'night') {
      type = requested;
    } else {
      // 'auto' or absent -> classify from the start (no end yet; the past-midnight
      // rule is applied later on stop).
      type = classifySleep(startIso, null, baby.timezone, baby.settings.targetBedtimeEarliest);
    }

    const result = await query<any>(
      'INSERT INTO sleep_sessions (baby_id, start_time, end_time, type, source_device) VALUES (?, ?, NULL, ?, ?)',
      [babyId, startSql, type, req.deviceLabel ?? null],
    );
    const insertId = (result as any).insertId;
    const row = await getSessionRow(insertId);
    res.status(201).json({ session: rowToSession(row) });
  }),
);

/** POST /manual { babyId, startTime, endTime, type? } -> 201 { session: Session }
 *  Insert a COMPLETED session (start + end). */
router.post(
  '/manual',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const babyId = Number(req.body?.babyId);
    if (!babyId) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const baby = await loadOwnedBaby(familyId, babyId);
    if (!baby) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const startIso = req.body?.startTime;
    const endIso = req.body?.endTime;
    if (!startIso || !endIso || new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      res.status(400).json({ error: 'invalid_range' });
      return;
    }

    const startSql = isoToSql(startIso);
    const endSql = isoToSql(endIso);

    const requested = req.body?.type;
    let type: SleepType;
    if (requested === 'nap' || requested === 'night') {
      type = requested;
    } else {
      // 'auto' or absent -> classify from start + end (a sleep that runs past
      // local midnight counts as the night sleep).
      type = classifySleep(startIso, endIso, baby.timezone, baby.settings.targetBedtimeEarliest);
    }

    const result = await query<any>(
      'INSERT INTO sleep_sessions (baby_id, start_time, end_time, type, source_device) VALUES (?, ?, ?, ?, ?)',
      [babyId, startSql, endSql, type, req.deviceLabel ?? null],
    );
    const insertId = (result as any).insertId;
    const row = await getSessionRow(insertId);
    res.status(201).json({ session: rowToSession(row) });
  }),
);

/** POST /:id/stop { endTime? } -> { session: Session } */
router.post(
  '/:id/stop',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const id = Number(req.params.id);
    const row = await getSessionRow(id);
    if (!row || !(await familyOwnsBaby(familyId, row.baby_id))) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (row.end_time) {
      res.status(409).json({ error: 'already_stopped' });
      return;
    }

    const endSql = req.body?.endTime ? isoToSql(req.body.endTime) : nowSql();

    // A nap that now runs past local midnight is really the night sleep. Only
    // ever upgrade nap -> night here; never downgrade an existing night.
    const sets = ['end_time = ?'];
    const params: any[] = [endSql];
    if (row.type === 'nap') {
      const baby = await loadOwnedBaby(familyId, row.baby_id);
      if (
        baby &&
        classifySleep(
          sqlToIso(row.start_time),
          sqlToIso(endSql),
          baby.timezone,
          baby.settings.targetBedtimeEarliest,
        ) === 'night'
      ) {
        sets.push('type = ?');
        params.push('night');
      }
    }
    params.push(id);
    await query(`UPDATE sleep_sessions SET ${sets.join(', ')} WHERE id = ?`, params);
    const updated = await getSessionRow(id);
    res.json({ session: rowToSession(updated) });
  }),
);

/** PATCH /:id { startTime?, endTime?, type? } -> { session: Session } */
router.patch(
  '/:id',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const id = Number(req.params.id);
    const row = await getSessionRow(id);
    if (!row || !(await familyOwnsBaby(familyId, row.baby_id))) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const sets: string[] = [];
    const params: any[] = [];

    if (req.body?.startTime !== undefined) {
      sets.push('start_time = ?');
      params.push(isoToSql(req.body.startTime));
    }
    if (req.body?.endTime !== undefined) {
      if (req.body.endTime === null) {
        sets.push('end_time = NULL');
      } else {
        sets.push('end_time = ?');
        params.push(isoToSql(req.body.endTime));
      }
    }
    if (req.body?.type !== undefined) {
      if (!VALID_TYPES.includes(req.body.type)) {
        res.status(400).json({ error: 'invalid_type' });
        return;
      }
      sets.push('type = ?');
      params.push(req.body.type);
    } else if (row.type === 'nap') {
      // No explicit type: re-derive from the (possibly edited) times so a nap
      // pushed at/after bedtime or past local midnight becomes the night sleep.
      // Upgrade only — never silently downgrade an existing night.
      const baby = await loadOwnedBaby(familyId, row.baby_id);
      if (baby) {
        const startIso =
          req.body?.startTime !== undefined ? req.body.startTime : sqlToIso(row.start_time);
        const endIso =
          req.body?.endTime !== undefined
            ? req.body.endTime // may be null (cleared)
            : row.end_time
              ? sqlToIso(row.end_time)
              : null;
        if (
          classifySleep(startIso, endIso, baby.timezone, baby.settings.targetBedtimeEarliest) ===
          'night'
        ) {
          sets.push('type = ?');
          params.push('night');
        }
      }
    }

    if (sets.length > 0) {
      params.push(id);
      await query(`UPDATE sleep_sessions SET ${sets.join(', ')} WHERE id = ?`, params);
    }

    const updated = await getSessionRow(id);
    res.json({ session: rowToSession(updated) });
  }),
);

/** DELETE /:id -> { ok: true } */
router.delete(
  '/:id',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const id = Number(req.params.id);
    const row = await getSessionRow(id);
    if (!row || !(await familyOwnsBaby(familyId, row.baby_id))) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    await query('DELETE FROM sleep_sessions WHERE id = ?', [id]);
    res.json({ ok: true });
  }),
);

export default router;
