import { Router } from 'express';
import { z } from 'zod';
import { wrap, HttpError } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import * as svc from './service.js';

export const extractRoutes = Router();

extractRoutes.post(
  '/rulesets/compose',
  requirePerm('review:work'),
  wrap(async (req, res) => {
    const { docId } = z.object({ docId: z.number().int() }).parse(req.body);
    res.json(await svc.composeRuleset(docId, { actorId: req.user!.userId }));
  }),
);

extractRoutes.get(
  '/rulesets/:id',
  requirePerm('review:work', 'collection:monitor'),
  wrap(async (req, res) => {
    const r = await svc.getRuleset(Number(req.params.id));
    if (!r) throw new HttpError(404, '룰셋을 찾을 수 없어요', 'NOT_FOUND');
    res.json(r);
  }),
);
