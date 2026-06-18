import { Router, Request, Response, NextFunction } from 'express';
import webpush from 'web-push';
import { query } from '../db';
import { requireAuth, familyOwnsBaby } from '../auth';
import { configurePush } from '../lib/notifier';

const router = Router();
type AsyncHandler = (req: Request, res: Response) => Promise<void>;
const wrap =
  (fn: AsyncHandler) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

/** GET /api/push/key — the public VAPID key (needed by the browser to subscribe). */
router.get('/key', (_req: Request, res: Response) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || '' });
});

/** POST /api/push/subscribe { babyId, subscription, leadMinutes? } (auth). */
router.post(
  '/subscribe',
  requireAuth,
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const { babyId, subscription, leadMinutes } = req.body || {};
    const bId = Number(babyId);
    if (
      !bId ||
      !subscription?.endpoint ||
      !subscription?.keys?.p256dh ||
      !subscription?.keys?.auth
    ) {
      res.status(400).json({ error: 'invalid_subscription' });
      return;
    }
    if (!(await familyOwnsBaby(familyId, bId))) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const lead = Number.isFinite(Number(leadMinutes)) ? Number(leadMinutes) : 15;
    await query(
      `INSERT INTO push_subscriptions (family_id, baby_id, endpoint, p256dh, auth, lead_minutes, enabled)
       VALUES (?, ?, ?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE
         baby_id = VALUES(baby_id), p256dh = VALUES(p256dh), auth = VALUES(auth),
         lead_minutes = VALUES(lead_minutes), enabled = 1`,
      [familyId, bId, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth, lead],
    );
    res.status(201).json({ ok: true });
  }),
);

/** POST /api/push/test (auth) — send a test notification to this family's devices. */
router.post(
  '/test',
  requireAuth,
  wrap(async (req: Request, res: Response): Promise<void> => {
    if (!configurePush()) {
      res.status(400).json({ error: 'push_not_configured' });
      return;
    }
    const familyId = req.familyId as number;
    const subs = await query<any>(
      'SELECT * FROM push_subscriptions WHERE family_id = ? AND enabled = 1',
      [familyId],
    );
    const payload = JSON.stringify({
      title: 'BabySleep ✅',
      body: 'Test notification — push is working!',
      url: '/',
    });
    let sent = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
        );
        sent++;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) {
          await query('DELETE FROM push_subscriptions WHERE id = ?', [s.id]);
        }
      }
    }
    res.json({ sent, total: subs.length });
  }),
);

/** POST /api/push/unsubscribe { endpoint } (auth). */
router.post(
  '/unsubscribe',
  requireAuth,
  wrap(async (req: Request, res: Response): Promise<void> => {
    const familyId = req.familyId as number;
    const endpoint = req.body?.endpoint;
    if (!endpoint) {
      res.status(400).json({ error: 'missing_endpoint' });
      return;
    }
    // Scope to the caller's family so one family can't delete another's sub.
    await query('DELETE FROM push_subscriptions WHERE endpoint = ? AND family_id = ?', [
      endpoint,
      familyId,
    ]);
    res.json({ ok: true });
  }),
);

export default router;
