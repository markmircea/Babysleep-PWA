import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../db';
import { rowToBaby } from '../mappers';
import { genToken, genFamilyCode, requireAuth } from '../auth';
import { nowSql } from '../lib/time';
import { Baby } from '../types';

const router = Router();

/** POST /family — create a family + first baby + a device. Public. */
router.post('/family', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { familyName, babyName, dob, timezone, napMode } = req.body || {};

    if (!babyName || !dob || !timezone || !napMode) {
      res.status(400).json({ error: 'missing_fields' });
      return;
    }
    if (napMode !== '2' && napMode !== '3') {
      res.status(400).json({ error: 'invalid_nap_mode' });
      return;
    }

    const name = familyName && String(familyName).trim() ? String(familyName).trim() : 'Family';

    // Generate a unique family code (retry on the rare collision).
    let familyCode = genFamilyCode();
    for (let i = 0; i < 5; i++) {
      const existing = await query<{ id: number }>(
        'SELECT id FROM families WHERE family_code = ? LIMIT 1',
        [familyCode],
      );
      if (existing.length === 0) break;
      familyCode = genFamilyCode();
    }

    const famResult = await query<any>(
      'INSERT INTO families (name, family_code) VALUES (?, ?)',
      [name, familyCode],
    );
    const familyId = (famResult as any).insertId;

    const babyResult = await query<any>(
      'INSERT INTO babies (family_id, name, dob, timezone, nap_mode) VALUES (?, ?, ?, ?, ?)',
      [familyId, String(babyName), String(dob), String(timezone), napMode],
    );
    const babyId = (babyResult as any).insertId;

    const token = genToken();
    await query(
      'INSERT INTO devices (family_id, token, last_seen) VALUES (?, ?, ?)',
      [familyId, token, nowSql()],
    );

    const rows = await query<any>('SELECT * FROM babies WHERE id = ? LIMIT 1', [babyId]);
    const baby: Baby = rowToBaby(rows[0]);

    res.status(201).json({ token, familyCode, baby });
  } catch (err) {
    next(err);
  }
});

/** POST /family/join — join an existing family by code. Public. */
router.post('/family/join', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { familyCode, deviceLabel } = req.body || {};

    if (!familyCode) {
      res.status(400).json({ error: 'missing_fields' });
      return;
    }

    const code = String(familyCode).trim().toUpperCase();
    const families = await query<{ id: number; name: string }>(
      'SELECT id, name FROM families WHERE family_code = ? LIMIT 1',
      [code],
    );
    if (families.length === 0) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const family = families[0];
    const label = deviceLabel && String(deviceLabel).trim() ? String(deviceLabel).trim() : null;

    const token = genToken();
    await query(
      'INSERT INTO devices (family_id, label, token, last_seen) VALUES (?, ?, ?, ?)',
      [family.id, label, token, nowSql()],
    );

    const babyRows = await query<any>(
      'SELECT * FROM babies WHERE family_id = ? ORDER BY id',
      [family.id],
    );
    const babies: Baby[] = babyRows.map(rowToBaby);

    res.json({ token, family: { id: family.id, name: family.name }, babies });
  } catch (err) {
    next(err);
  }
});

/** DELETE /family — permanently delete the caller's family and ALL its data.
 *  Auth required. Babies, sleep_sessions, devices, push_subscriptions and
 *  notification_log all cascade off the families row (ON DELETE CASCADE). */
router.delete('/family', requireAuth, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const familyId = req.familyId as number;
    await query('DELETE FROM families WHERE id = ?', [familyId]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
