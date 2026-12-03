import { Router } from 'express';
import { z } from 'zod';
import { wrap } from '../../common/http.js';
import { requirePerm, requireAuth } from '../../middleware/auth.js';
import * as svc from './service.js';
import * as notice from './notice.js';

export const calendarRoutes = Router();

calendarRoutes.post(
  '/events',
  requirePerm('calendar:manage'),
  wrap(async (req, res) => {
    const b = z.object({ matchId: z.number().int(), provider: z.enum(['Google', 'Apple']).nullish() }).parse(req.body);
    res.status(201).json(await svc.addEvent(req.user!.userId, b.matchId, b.provider ?? null));
  }),
);
calendarRoutes.get(
  '/events',
  requirePerm('calendar:manage'),
  wrap(async (req, res) => {
    res.json(await svc.listEvents(req.user!.userId));
  }),
);
calendarRoutes.delete(
  '/events/:id',
  requirePerm('calendar:manage'),
  wrap(async (req, res) => {
    await svc.cancel(req.user!.userId, Number(req.params.id));
    res.json({ ok: true });
  }),
);
calendarRoutes.post(
  '/events/:id/reconnect',
  requirePerm('calendar:manage'),
  wrap(async (req, res) => {
    res.json(await svc.reconnect(req.user!.userId, Number(req.params.id)));
  }),
);
calendarRoutes.post(
  '/events/dispatch',
  requirePerm('collection:monitor'),
  wrap(async (_req, res) => {
    res.json(await svc.dispatchDue());
  }),
);
calendarRoutes.get(
  '/notices',
  requireAuth,
  wrap(async (req, res) => {
    res.json(await notice.list(req.user!.userId));
  }),
);
calendarRoutes.post(
  '/notices/read',
  requireAuth,
  wrap(async (req, res) => {
    const b = z.object({ id: z.number().int().optional() }).parse(req.body ?? {});
    await notice.markRead(req.user!.userId, b.id);
    res.json({ ok: true });
  }),
);
