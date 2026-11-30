import { Router } from 'express';
import { wrap, HttpError } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import { emit } from '../../common/events.js';
import { one } from '../../config/db.js';
import * as svc from './service.js';

export const profileRoutes = Router();

profileRoutes.get(
  '/profiles/me',
  requirePerm('profile:manage'),
  wrap(async (req, res) => {
    const p = await svc.getProfile(req.user!.userId);
    const gate = await one(
      'SELECT gate_event_id, reason FROM gate_event WHERE gate_code="G2" AND subject_type="profile" AND subject_id=? AND released_at IS NULL',
      [req.user!.userId],
    );
    res.json({ profile: p ?? null, gate: gate ?? null });
  }),
);

async function save(req: any, res: any, partial: boolean) {
  const r = await svc.saveProfile(req.user!.userId, svc.profileSchema.parse(req.body), partial);
  if (!r.ok) throw new HttpError(422, '필수 항목이 비어 있어 저장할 수 없어요', 'GATE_G2', { gate: r.gate });
  emit('rescreen.requested', { userIds: [req.user!.userId], reason: '프로필 변경' });
  res.json(r);
}
profileRoutes.post(
  '/profiles',
  requirePerm('profile:manage'),
  wrap((req, res) => save(req, res, false)),
);
profileRoutes.patch(
  '/profiles/me',
  requirePerm('profile:manage'),
  wrap((req, res) => save(req, res, true)),
);
