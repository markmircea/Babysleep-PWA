import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../db';
import { familyOwnsBaby } from '../auth';
import { rowToBaby, rowToSession } from '../mappers';
import { computeSweetSpot } from '../lib/sweetspot';
import { isoToSql } from '../lib/time';
import { NapMode } from '../types';

const router = Router();

/** Forward async rejections to the global error handler (Express 4). */
type AsyncHandler = (req: Request, res: Response) => Promise<void>;
const wrap =
  (fn: AsyncHandler) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

/** GET /sweetspot?babyId=&napMode= -> SweetSpot */
router.get(
  '/sweetspot',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const babyId = Number(req.query.babyId);
    if (!babyId) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (!(await familyOwnsBaby(familyId, babyId))) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const babyRows = await query<any>('SELECT * FROM babies WHERE id = ? LIMIT 1', [babyId]);
    if (babyRows.length === 0) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const baby = rowToBaby(babyRows[0]);

    const requested = req.query.napMode;
    const napMode: NapMode =
      requested === '2' || requested === '3' ? (requested as NapMode) : baby.napMode;

    // Load the learning window (recent state + history the adaptive model learns from).
    const lookbackDays = Math.max(2, baby.settings.learningWindowDays);
    const fromSql = isoToSql(
      new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString(),
    );
    const sessionRows = await query<any>(
      'SELECT * FROM sleep_sessions WHERE baby_id = ? AND (end_time IS NULL OR start_time >= ?) ORDER BY start_time',
      [babyId, fromSql],
    );
    const sessions = sessionRows.map(rowToSession);

    res.json(computeSweetSpot(baby, sessions, napMode));
  }),
);

export default router;
