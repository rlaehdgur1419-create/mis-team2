import { Router } from 'express';
import { z } from 'zod';
import { wrap } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import { recordActivity } from '../m09-partner/activity.js';
import * as svc from './service.js';

export const explainRoutes = Router();

explainRoutes.post(
  '/explanations/compose',
  requirePerm('explain:view'),
  wrap(async (req, res) => {
    const { policyId } = z.object({ policyId: z.number().int() }).parse(req.body);
    const r = await svc.compose(policyId, req.user!.userId);
    if (req.user!.role === '청년') await recordActivity(req.user!.userId, policyId, '해설');
    res.json(r);
  }),
);
explainRoutes.get(
  '/explanations/policy/:policyId',
  requirePerm('explain:view'),
  wrap(async (req, res) => {
    res.json(await svc.compose(Number(req.params.policyId), req.user!.userId));
  }),
);
