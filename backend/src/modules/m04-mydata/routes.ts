import { Router } from 'express';
import { z } from 'zod';
import { wrap, HttpError } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import { emit } from '../../common/events.js';
import { audit } from '../m00-trace/service.js';
import { activeConsent } from './consent.js';
import { revoke } from './revoke.js';
import * as svc from './service.js';
import { saveSelfIncome, deleteSelfIncome, linkSelfIncome } from './selfIncome.js';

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

/** R2-12 연소득 직접 입력 (가구 연소득, 세전, 원) → 소득분위 재산정 후 다시 판정 */
mydataRoutes.put(
  '/mydata/self-income',
  requirePerm('mydata:manage'),
  wrap(async (req, res) => {
    const { annualIncome } = z
      .object({
        annualIncome: z.coerce
          .number({ error: '연소득을 숫자로 입력해 주세요' })
          .int()
          .min(0, '연소득은 0원 이상이에요')
          .max(10_000_000_000, '연소득이 너무 커요'),
      })
      .parse(req.body);
    await saveSelfIncome(req.user!.userId, annualIncome);
    await audit('연소득직접입력', req.user!.userId, 'self_income', req.user!.userId);
    emit('rescreen.requested', { userIds: [req.user!.userId], reason: '연소득 직접 입력' });
    res.json(await svc.maskedView(req.user!.userId));
  }),
);

/** R2-13 직접 입력으로 계산한 소득분위를 마이데이터 연동된 정보에 반영 */
mydataRoutes.post(
  '/mydata/self-income/link',
  requirePerm('mydata:manage'),
  wrap(async (req, res) => {
    const r = await linkSelfIncome(req.user!.userId);
    if (!r.ok) throw new HttpError(409, '먼저 연소득을 입력해 주세요', 'SELF_INCOME_REQUIRED');
    await audit('연소득마이데이터연동', req.user!.userId, 'self_income', req.user!.userId);
    emit('rescreen.requested', { userIds: [req.user!.userId], reason: '연소득 직접 입력 연동' });
    res.json(await svc.maskedView(req.user!.userId));
  }),
);

mydataRoutes.delete(
  '/mydata/self-income',
  requirePerm('mydata:manage'),
  wrap(async (req, res) => {
    await deleteSelfIncome(req.user!.userId);
    await audit('연소득직접입력삭제', req.user!.userId, 'self_income', req.user!.userId);
    emit('rescreen.requested', { userIds: [req.user!.userId], reason: '연소득 직접 입력 삭제' });
    res.json(await svc.maskedView(req.user!.userId));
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
