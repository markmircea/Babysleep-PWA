import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { query } from './db';
import { nowSql } from './lib/time';

// Augment Express's Request so handlers can read req.familyId after requireAuth.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      familyId?: number;
      deviceId?: number;
      deviceLabel?: string | null;
    }
  }
}

/** 48-char url-safe random device token (base64url of 36 random bytes). */
export function genToken(): string {
  return crypto.randomBytes(36).toString('base64url');
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no ambiguous chars (I,O,0,1)

/** Short, human-friendly family code: 6 chars from A–Z/2–9 (no ambiguous). */
export function genFamilyCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

/** Express middleware: authenticate via `Authorization: Bearer <token>`. */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    const token = match ? match[1].trim() : '';
    if (!token) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }

    const rows = await query<{ id: number; family_id: number; label: string | null }>(
      'SELECT id, family_id, label FROM devices WHERE token = ? LIMIT 1',
      [token],
    );
    if (rows.length === 0) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }

    req.familyId = rows[0].family_id;
    req.deviceId = rows[0].id;
    req.deviceLabel = rows[0].label ?? null;
    await query('UPDATE devices SET last_seen = ? WHERE token = ?', [nowSql(), token]);
    next();
  } catch (err) {
    next(err);
  }
}

/** True when the baby belongs to the given family. */
export async function familyOwnsBaby(familyId: number, babyId: number): Promise<boolean> {
  const rows = await query<{ id: number }>(
    'SELECT id FROM babies WHERE id = ? AND family_id = ? LIMIT 1',
    [babyId, familyId],
  );
  return rows.length > 0;
}
