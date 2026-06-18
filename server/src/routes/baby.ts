import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../db';
import { rowToBaby } from '../mappers';
import { Baby, DEFAULT_SETTINGS } from '../types';

const router = Router();

/** Load a baby owned by the family, or null. */
async function loadOwnedBaby(familyId: number, babyId: number): Promise<any | null> {
  const rows = await query<any>(
    'SELECT * FROM babies WHERE id = ? AND family_id = ? LIMIT 1',
    [babyId, familyId],
  );
  return rows.length > 0 ? rows[0] : null;
}

/** GET /:id — fetch a baby owned by the authenticated family. */
router.get('/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const familyId = req.familyId as number;
    const babyId = Number(req.params.id);

    const row = await loadOwnedBaby(familyId, babyId);
    if (!row) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const baby: Baby = rowToBaby(row);
    res.json(baby);
  } catch (err) {
    next(err);
  }
});

/** PUT /:id — update a baby owned by the authenticated family. */
router.put('/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const familyId = req.familyId as number;
    const babyId = Number(req.params.id);

    const existing = await loadOwnedBaby(familyId, babyId);
    if (!existing) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const { name, dob, timezone, napMode, wwOverrides, eveningThresholdHour, settings } =
      req.body || {};

    if (napMode !== undefined && napMode !== '2' && napMode !== '3') {
      res.status(400).json({ error: 'invalid_nap_mode' });
      return;
    }

    const sets: string[] = [];
    const params: any[] = [];

    if (name !== undefined) {
      sets.push('name = ?');
      params.push(String(name));
    }
    if (dob !== undefined) {
      sets.push('dob = ?');
      params.push(String(dob));
    }
    if (timezone !== undefined) {
      sets.push('timezone = ?');
      params.push(String(timezone));
    }
    if (napMode !== undefined) {
      sets.push('nap_mode = ?');
      params.push(napMode);
    }
    if (wwOverrides !== undefined) {
      // null clears the overrides (revert to age defaults); otherwise store as JSON.
      sets.push('ww_overrides = ?');
      params.push(wwOverrides === null ? null : JSON.stringify(wwOverrides));
    }
    if (eveningThresholdHour !== undefined) {
      sets.push('evening_threshold_hour = ?');
      params.push(Number(eveningThresholdHour));
    }
    if (settings !== undefined) {
      // Merge partial settings over defaults + whatever is already stored.
      let stored: any = existing.settings ?? {};
      if (typeof stored === 'string') {
        try {
          stored = JSON.parse(stored);
        } catch {
          stored = {};
        }
      }
      const merged = { ...DEFAULT_SETTINGS, ...stored, ...(settings ?? {}) };
      sets.push('settings = ?');
      params.push(JSON.stringify(merged));
    }

    if (sets.length > 0) {
      params.push(babyId);
      await query(`UPDATE babies SET ${sets.join(', ')} WHERE id = ?`, params);
    }

    const rows = await query<any>('SELECT * FROM babies WHERE id = ? LIMIT 1', [babyId]);
    const baby: Baby = rowToBaby(rows[0]);
    res.json(baby);
  } catch (err) {
    next(err);
  }
});

export default router;
