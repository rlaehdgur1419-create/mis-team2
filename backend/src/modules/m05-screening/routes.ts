import { Router } from 'express';
import { wrap } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import { recordActivity } from '../m09-partner/activity.js';
import * as svc from './service.js';

export const screeningRoutes = Router();

screeningRoutes.post(
  '/matches/screen',
  requirePerm('match:screen'),
  wrap(async (req, res) => {
    res.json(await svc.screen(req.user!.userId));
  }),
);
screeningRoutes.get(
  '/matches',
  requirePerm('match:screen'),
  wrap(async (req, res) => {
    res.json(await svc.listMatches(req.user!.userId));
  }),
);
screeningRoutes.get(
  '/matches/:id/evidence',
  requirePerm('match:screen', 'review:work'),
  wrap(async (req, res) => {
    const own = req.user!.perms.has('review:work') ? null : req.user!.userId;
    const ev = await svc.evidence(Number(req.params.id), own);
    if (own) await recordActivity(req.user!.userId, ev.policy.id, '조회');
    res.json(ev);
  }),
);
