import { Router } from 'express';
import { z } from 'zod';
import { wrap, HttpError } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import { q, one, exec } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { audit } from '../m00-trace/service.js';
import { aggregate, view, reevaluate } from './aggregate.js';
import { run } from './campaign.js';
import { report } from './report.js';

export const partnerRoutes = Router();

/** 제휴사는 자기 조직만, 운영자(partner:admin)는 전체 */
function scope(req: any): number | null {
  if (req.user.perms.has('partner:admin')) return null;
  if (!req.user.partnerId) throw new HttpError(403, '소속 제휴 조직이 없는 계정이에요', 'NO_PARTNER');
  return req.user.partnerId;
}

const target = z.object({ region: z.string().nullish(), ageBand: z.string().nullish(), employmentType: z.string().nullish() });

partnerRoutes.get(
  '/partnership-requests',
  requirePerm('partner:request', 'partner:admin'),
  wrap(async (req, res) => {
    const pid = scope(req);
    res.json(
      await q(
        `SELECT r.*, p.name AS partner_name, p.partner_type, (SELECT COUNT(*) FROM campaign c WHERE c.request_id=r.request_id) AS campaign_cnt,
     (SELECT COUNT(*) FROM demand_aggregate a WHERE a.request_id=r.request_id AND a.below_threshold=TRUE) AS blocked_cnt
     FROM partnership_request r JOIN partner p ON p.partner_id=r.partner_id ${pid != null ? 'WHERE r.partner_id=?' : ''} ORDER BY r.request_id DESC`,
        pid != null ? [pid] : [],
      ),
    );
  }),
);

partnerRoutes.post(
  '/partnership-requests',
  requirePerm('partner:request'),
  wrap(async (req, res) => {
    const b = z.object({ requestType: z.enum(['타겟홍보', '중개']), target }).parse(req.body);
    const pid = req.user!.partnerId;
    if (!pid) throw new HttpError(403, '소속 제휴 조직이 없는 계정이에요', 'NO_PARTNER');
    const p = await one<any>('SELECT partner_type FROM partner WHERE partner_id=?', [pid]);
    if (b.requestType === '타겟홍보' && p.partner_type !== '지자체')
      throw new HttpError(422, '타겟 홍보는 지자체만 요청할 수 있어요 (BR-BIZ-02)', 'TYPE');
    if (b.requestType === '중개' && p.partner_type !== '금융사')
      throw new HttpError(422, '추천·중개는 금융사만 요청할 수 있어요 (BR-BIZ-02)', 'TYPE');
    const r = await exec('INSERT INTO partnership_request (partner_id, request_type, target_condition, received_at) VALUES (?,?,?,?)', [
      pid,
      b.requestType,
      JSON.stringify(b.target),
      nowSql(),
    ]);
    await audit('제휴요청', req.user!.userId, 'partnership_request', r.insertId);
    res.status(201).json({ requestId: r.insertId, aggregates: await aggregate(r.insertId, b.target) });
  }),
);

partnerRoutes.get(
  '/partnership-requests/:id/aggregates',
  requirePerm('partner:request', 'partner:admin'),
  wrap(async (req, res) => {
    const pid = scope(req);
    const r = await one<any>('SELECT * FROM partnership_request WHERE request_id=?', [req.params.id]);
    if (!r || (pid != null && r.partner_id !== pid)) throw new HttpError(404, '요청을 찾을 수 없어요', 'NOT_FOUND');
    res.json({ request: r, aggregates: await view(r.request_id) });
  }),
);

/** 비식별 집계 반출 — 임계 통과 세그먼트만, 반출 감사 기록 */
partnerRoutes.post(
  '/aggregates/export',
  requirePerm('partner:request'),
  wrap(async (req, res) => {
    const { requestId } = z.object({ requestId: z.number().int() }).parse(req.body);
    const r = await one<any>('SELECT * FROM partnership_request WHERE request_id=? AND partner_id=?', [requestId, req.user!.partnerId]);
    if (!r) throw new HttpError(404, '요청을 찾을 수 없어요', 'NOT_FOUND');
    const rows = (await view(requestId)).filter((x) => !x.blocked);
    await audit('비식별집계반출', req.user!.userId, 'partnership_request', requestId, `${rows.length}행`, true);
    res.json({ rows });
  }),
);

partnerRoutes.post(
  '/campaigns',
  requirePerm('partner:request'),
  wrap(async (req, res) => {
    const b = z.object({ requestId: z.number().int(), title: z.string().min(2).max(200) }).parse(req.body);
    res.status(201).json(await run(b.requestId, req.user!.partnerId, b.title, req.user!.userId));
  }),
);

partnerRoutes.get(
  '/reports',
  requirePerm('partner:request', 'partner:admin'),
  wrap(async (req, res) => {
    res.json(await report(scope(req), req.user!.userId));
  }),
);

partnerRoutes.post(
  '/aggregates/reevaluate',
  requirePerm('partner:admin'),
  wrap(async (_req, res) => {
    res.json(await reevaluate());
  }),
);
