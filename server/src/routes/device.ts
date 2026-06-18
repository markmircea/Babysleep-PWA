import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../db';

const router = Router();
type AsyncHandler = (req: Request, res: Response) => Promise<void>;
const wrap =
  (fn: AsyncHandler) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

/** GET /api/device — this device's caregiver name (label). */
router.get(
  '/',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const rows = await query<{ label: string | null }>(
      'SELECT label FROM devices WHERE id = ? LIMIT 1',
      [req.deviceId],
    );
    res.json({ name: rows[0]?.label ?? null });
  }),
);

/** PUT /api/device { name } — set this device's caregiver name (used as "by X"). */
router.put(
  '/',
  wrap(async (req: Request, res: Response): Promise<void> => {
    const raw = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
    const name = raw || null;
    await query('UPDATE devices SET label = ? WHERE id = ?', [name, req.deviceId]);
    res.json({ ok: true, name });
  }),
);

export default router;
