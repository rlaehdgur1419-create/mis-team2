import { Router } from 'express';
import { z } from 'zod';
import { wrap, HttpError } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import { one } from '../../config/db.js';
import { approve, affectedPolicies } from './correction.js';
import * as svc from './service.js';

export const reviewRoutes = Router();

const corr = z.object({
  ruleType: z.enum(['나이', '소득', '거주', '가구원수', '고용형태', '주거형태']),
  comparator: z.enum(['>=', '<=', '=', 'IN']).nullable(),
  thresholdNum: z.number().nullable(),
  thresholdText: z.string().max(200).nullable(),
});

reviewRoutes.get(
  '/reviews/queue',
  requirePerm('review:work'),
  wrap(async (req, res) => {
    res.json(await svc.queue(req.query.status as string | undefined));
  }),
);
reviewRoutes.get(
  '/reviews/:id',
  requirePerm('review:work'),
  wrap(async (req, res) => {
    res.json(await svc.detail(Number(req.params.id)));
  }),
);
reviewRoutes.post(
  '/reviews/verdict',
  requirePerm('review:work'),
  wrap(async (req, res) => {
    const b = z
      .object({
        reviewId: z.number().int(),
        verdict: z.enum(['적합', '오매칭', '보류']),
        reason: z.string().max(500).nullish(),
        correction: corr.nullish(),
        reextract: z.boolean().optional(),
      })
      .parse(req.body);
    res.json(await svc.decide(req.user!.userId, req.user!.name, b));
  }),
);
/** 보정 영향 범위 미리보기 (G4 판단 근거) */
reviewRoutes.post(
  '/corrections/preview',
  requirePerm('review:work'),
  wrap(async (req, res) => {
    const b = z.object({ policyId: z.number().int(), correction: corr }).parse(req.body);
    res.json({ affected: await affectedPolicies(b.policyId, b.correction) });
  }),
);
reviewRoutes.post(
  '/corrections/:id/approve',
  requirePerm('correction:approve'),
  wrap(async (req, res) => {
    const r = await approve(Number(req.params.id), req.user!.userId);
    if (!r) throw new HttpError(409, '이미 승인되었거나 없는 보정 규칙이에요', 'CONFLICT');
    res.json(r);
  }),
);
/** G1 해제 = 전문가의 '적합' 판정과 동일 경로 */
reviewRoutes.post(
  '/gates/G1/clear',
  requirePerm('review:work'),
  wrap(async (req, res) => {
    const { rulesetId } = z.object({ rulesetId: z.number().int() }).parse(req.body);
    const t = await one<any>("SELECT review_id FROM review_task WHERE ruleset_id=? AND task_status<>'완료' ORDER BY review_id LIMIT 1", [
      rulesetId,
    ]);
    if (!t) throw new HttpError(404, '대기 중인 검수 건이 없어요', 'NOT_FOUND');
    res.json(await svc.decide(req.user!.userId, req.user!.name, { reviewId: t.review_id, verdict: '적합' }));
  }),
);
/** 운영자 «검수 요청 보내기» / 취소 */
reviewRoutes.post(
  '/reviews/request',
  requirePerm('collection:monitor'),
  wrap(async (req, res) => {
    const b = z.object({ rulesetId: z.number().int(), cancel: z.boolean().optional() }).parse(req.body);
    res.json(await svc.request(b.rulesetId, req.user!.userId, b.cancel));
  }),
);
