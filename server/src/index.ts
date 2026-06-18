import * as dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';

import { requireAuth } from './auth';
import familyRouter from './routes/family';
import babyRouter from './routes/baby';
import sleepRouter from './routes/sleep';
import sweetspotRouter from './routes/sweetspot';
import pushRouter from './routes/push';
import deviceRouter from './routes/device';
import { startScheduler } from './lib/notifier';

dotenv.config();

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.use('/api', familyRouter); // public (join/create)
app.use('/api/push', pushRouter); // /key public; subscribe/unsubscribe guard internally
app.use('/api/device', requireAuth, deviceRouter);
app.use('/api/baby', requireAuth, babyRouter);
app.use('/api/sleep', requireAuth, sleepRouter);
app.use('/api', requireAuth, sweetspotRouter);

// Global error handler.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'server_error' });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`BabySleep API listening on :${port}`);
  startScheduler(); // SweetSpot push notifications (no-op if VAPID keys unset)
});

export default app;
