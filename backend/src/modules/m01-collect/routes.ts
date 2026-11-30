import { Router } from 'express';
import { wrap } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import { q } from '../../config/db.js';
import { dday } from '../../common/dday.js';
import * as svc from './service.js';

export const collectRoutes = Router();

/** 정책 목록: 로그인 사용자 열람(보류 룰셋 정책 제외 — G1 방화벽) */
collectRoutes.get(
  '/policies',
  requirePerm('policy:read'),
  wrap(async (req, res) => {
    const region = typeof req.query.region === 'string' ? req.query.region : null;
    const rows = await q<any>(
      `SELECT p.policy_id, p.title, p.agency, p.region, p.category, p.benefit_summary, p.current_deadline, rs.verification_status
     FROM policy p JOIN eligibility_ruleset rs ON rs.policy_id=p.policy_id AND rs.is_current=TRUE
     WHERE rs.verification_status<>'보류' AND (p.current_deadline IS NULL OR p.current_deadline>=CURDATE()) ${region ? 'AND p.region LIKE ?' : ''}
     ORDER BY p.current_deadline`,
      region ? [`%${region}%`] : [],
    );
    res.json(rows.map((r) => ({ ...r, dday: dday(r.current_deadline) })));
  }),
);

/** 운영자 전용 (FR-003·FR-012). 수동 실행·주기 편집 API 없음 (FR-013) */
collectRoutes.get(
  '/collection/dashboard',
  requirePerm('collection:monitor'),
  wrap(async (_req, res) => {
    res.json(await svc.dashboard());
  }),
);
