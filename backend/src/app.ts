import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { pool } from './config/db.js';
import { loadUser } from './middleware/auth.js';
import { errorHandler } from './middleware/error.js';
import { authRoutes } from './modules/m03-profile/auth.routes.js';
import { profileRoutes } from './modules/m03-profile/routes.js';
import { traceRoutes } from './modules/m00-trace/routes.js';
import { collectRoutes } from './modules/m01-collect/routes.js';
import { extractRoutes } from './modules/m02-extract/routes.js';
import { mydataRoutes } from './modules/m04-mydata/routes.js';
import { screeningRoutes } from './modules/m05-screening/routes.js';
import { explainRoutes } from './modules/m06-explain/routes.js';
import { calendarRoutes } from './modules/m07-calendar/routes.js';
import { reviewRoutes } from './modules/m08-review/routes.js';
import { partnerRoutes } from './modules/m09-partner/routes.js';
import { adminRoutes } from './modules/admin/routes.js';
import { dashboardRoutes } from './modules/dashboard/routes.js';
import { originalRoutes } from './modules/m01-collect/original.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(cors({ origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()), credentials: true }));
  app.use(express.json({ limit: '200kb' }));

  const api = express.Router();
  api.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ ok: true, db: 'up', time: new Date().toISOString() });
    } catch {
      res.status(503).json({ ok: false, db: 'down' });
    }
  });
  api.use(loadUser);
  for (const r of [
    dashboardRoutes,
    authRoutes,
    profileRoutes,
    traceRoutes,
    collectRoutes,
    originalRoutes,
    extractRoutes,
    mydataRoutes,
    screeningRoutes,
    explainRoutes,
    calendarRoutes,
    reviewRoutes,
    partnerRoutes,
    adminRoutes,
  ])
    api.use(r);
  api.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: '없는 API예요' } }));

  app.use('/api', api);
  app.use(errorHandler);
  return app;
}
