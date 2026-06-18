import webpush from 'web-push';
import { DateTime } from 'luxon';
import { query } from '../db';
import { rowToBaby, rowToSession } from '../mappers';
import { computeSweetSpot } from './sweetspot';
import { isoToSql } from './time';

const LEAD_MINUTES = 15; // the "heads-up before" ping
const CATCH_SECONDS = 300; // fire if a target is up to 5 min in the past (jitter/restart slack)
let configured = false;

export function configurePush(): boolean {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  configured = true;
  return true;
}

async function sendToBaby(babyId: number, payload: object) {
  const subs = await query<any>(
    'SELECT * FROM push_subscriptions WHERE baby_id = ? AND enabled = 1',
    [babyId],
  );
  const body = JSON.stringify(payload);
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        body,
      );
    } catch (e: any) {
      // 404/410 => the subscription is dead; drop it. Others are transient.
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await query('DELETE FROM push_subscriptions WHERE id = ?', [s.id]);
      } else {
        console.error('push send error', e?.statusCode || e?.message);
      }
    }
  }
}

/** Fire the once-daily Vitamin D reminder if its local time has just arrived.
 *  Deduped per day via notification_log (kind 'vitamind', predicted_for = today's
 *  reminder instant). Sends to every subscribed device in the family. */
async function sendVitaminDIfDue(baby: ReturnType<typeof rowToBaby>, now: DateTime) {
  const s = baby.settings;
  if (!s.vitaminDEnabled) return;
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.vitaminDTime || '');
  if (!m) return;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return;

  // Today's reminder instant in the baby's timezone, as UTC.
  const target = now
    .setZone(baby.timezone)
    .set({ hour, minute, second: 0, millisecond: 0 })
    .toUTC();
  const diff = target.diff(now, 'seconds').seconds;
  if (diff > 0 || diff <= -CATCH_SECONDS) return; // not due yet, or too stale

  try {
    await query(
      'INSERT INTO notification_log (baby_id, kind, is_lead, predicted_for) VALUES (?, ?, ?, ?)',
      [baby.id, 'vitamind', 0, isoToSql(target.toISO() as string)],
    );
  } catch (e: any) {
    if (e?.code === 'ER_DUP_ENTRY') return; // already sent today
    throw e;
  }

  await sendToBaby(baby.id, {
    title: `Vitamin D 💊 — ${baby.name}`,
    body: `Time for ${baby.name}'s Vigantol (vitamin D) drops.`,
    url: '/',
  });
}

/** One scheduler pass: for each baby with subscriptions, fire the lead/at-time
 *  SweetSpot pings when their moment arrives (deduped via notification_log).
 *  Each baby is isolated so one failure doesn't abort the whole pass. */
async function tick() {
  if (!configured) return;
  const rows = await query<any>(
    `SELECT DISTINCT b.* FROM babies b
       JOIN push_subscriptions ps ON ps.baby_id = b.id
      WHERE ps.enabled = 1`,
  );
  const now = DateTime.utc();

  for (const row of rows) {
    try {
      const baby = rowToBaby(row);

      // Daily Vitamin D (Vigantol) reminder — independent of sleep state.
      await sendVitaminDIfDue(baby, now);

      const lookbackDays = Math.max(2, baby.settings.learningWindowDays);
      const fromSql = isoToSql(now.minus({ days: lookbackDays }).toISO() as string);
      const sessRows = await query<any>(
        'SELECT * FROM sleep_sessions WHERE baby_id = ? AND (end_time IS NULL OR start_time >= ?) ORDER BY start_time',
        [baby.id, fromSql],
      );
      const ss = computeSweetSpot(baby, sessRows.map(rowToSession), baby.napMode);
      if (ss.status !== 'predict' || !ss.predictedTime || !ss.nextType) continue;

      const predicted = DateTime.fromISO(ss.predictedTime, { zone: 'utc' });
      const predForSql = isoToSql(predicted.toISO() as string);
      const targets: { lead: 0 | 1; at: DateTime }[] = [
        { lead: 1, at: predicted.minus({ minutes: LEAD_MINUTES }) },
        { lead: 0, at: predicted },
      ];

      for (const t of targets) {
        const diff = t.at.diff(now, 'seconds').seconds;
        // Fire once the target has arrived, with slack for tick jitter / brief
        // downtime. The unique notification_log key prevents a double-send.
        if (diff > 0 || diff <= -CATCH_SECONDS) continue;

        try {
          await query(
            'INSERT INTO notification_log (baby_id, kind, is_lead, predicted_for) VALUES (?, ?, ?, ?)',
            [baby.id, ss.nextType, t.lead, predForSql],
          );
        } catch (e: any) {
          if (e?.code === 'ER_DUP_ENTRY') continue; // already sent this ping
          throw e;
        }

        const verb = ss.nextType === 'night' ? 'Bedtime' : 'Nap time';
        const when = predicted.setZone(baby.timezone).toFormat('h:mm a');
        const title = t.lead ? `${verb} soon — ${baby.name}` : `${verb} — ${baby.name}`;
        const bodyText = t.lead
          ? `SweetSpot is ${when}. Start winding down.`
          : `It's ${baby.name}'s SweetSpot (${when}). Time to put her down.`;
        await sendToBaby(baby.id, { title, body: bodyText, url: '/' });
      }
    } catch (e) {
      console.error('notifier: baby pass failed', e);
    }
  }
}

let timer: ReturnType<typeof setInterval> | null = null;

export function startScheduler() {
  if (!configurePush()) {
    console.log('push: VAPID keys not set — notification scheduler disabled');
    return;
  }
  if (timer) return;
  timer = setInterval(() => {
    tick().catch((e) => console.error('notifier tick error', e));
  }, 60_000);
  console.log('push: SweetSpot notification scheduler started (every 60s)');
}
