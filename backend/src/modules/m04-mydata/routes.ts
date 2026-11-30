import { Router } from 'express';
import { z } from 'zod';
import { wrap, HttpError } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import { emit } from '../../common/events.js';
import { audit } from '../m00-trace/service.js';
import { activeConsent } from './consent.js';
import { revoke } from './revoke.js';
import * as svc from './service.js';

export const mydataRoutes = Router();
const item = z.enum(['소득분위', '건보료', '주거형태']);

mydataRoutes.get(
  '/mydata',
  requirePerm('mydata:manage'),
  wrap(async (req, res) => {
    res.json(await svc.maskedView(req.user!.userId));
  }),
);

mydataRoutes.post(
  '/consents',
  requirePerm('mydata:manage'),
  wrap(async (req, res) => {
    const { items } = z.object({ items: z.array(item) }).parse(req.body);
    const r = await svc.consentAndFetch(req.user!.userId, items);
    if (!r.ok) throw new HttpError(422, '동의한 항목이 없어 연동할 수 없어요', 'GATE_G3', { gate: r.gate });
    emit('rescreen.requested', { userIds: [req.user!.userId], reason: '마이데이터 연동' });
    res.json(r);
  }),
);

mydataRoutes.post(
  '/consents/fallback',
  requirePerm('mydata:manage'),
  wrap(async (req, res) => {
    await svc.chooseFallback(req.user!.userId);
    res.json({ ok: true });
  }),
);

/** 전체 철회 또는 ?items=소득분위,건보료 항목별 철회 */
mydataRoutes.delete(
  '/consents/:id',
  requirePerm('mydata:manage'),
  wrap(async (req, res) => {
    const c = await activeConsent(req.user!.userId);
    if (!c || c.consentId !== Number(req.params.id)) throw new HttpError(404, '유효한 동의가 없어요', 'NOT_FOUND');
    const items = typeof req.query.items === 'string' ? z.array(item).parse(req.query.items.split(',')) : undefined;
    await revoke(req.user!.userId, c.consentId, items);
    await audit('마이데이터철회', req.user!.userId, 'consent', c.consentId, items?.join(',') ?? '전체');
    emit('rescreen.requested', { userIds: [req.user!.userId], reason: '마이데이터 철회' });
    res.json(await svc.maskedView(req.user!.userId));
  }),
);
