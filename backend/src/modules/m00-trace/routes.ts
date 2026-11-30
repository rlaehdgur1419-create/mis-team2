import { Router } from 'express';
import { wrap } from '../../common/http.js';
import { requirePerm } from '../../middleware/auth.js';
import { q } from '../../config/db.js';
import * as m00 from './service.js';

export const traceRoutes = Router();

traceRoutes.get(
  '/gates',
  requirePerm('gate:read'),
  wrap(async (req, res) => {
    const codes = typeof req.query.codes === 'string' ? (req.query.codes.split(',') as m00.GateCode[]) : undefined;
    res.json({ open: await m00.openGates(codes), history: await m00.gateHistory(60), meta: m00.GATE_META });
  }),
);

traceRoutes.get(
  '/trace/:type/:id',
  requirePerm('gate:read', 'audit:read'),
  wrap(async (req, res) => {
    res.json(await m00.trace(String(req.params.type), Number(req.params.id)));
  }),
);

traceRoutes.get(
  '/audit',
  requirePerm('audit:read'),
  wrap(async (req, res) => {
    const limit = Math.min(Number(req.query.limit ?? 100), 500);
    res.json(
      await q(
        'SELECT a.audit_id, a.action, a.target_type, a.target_id, a.detail, a.external_export, a.occurred_at, u.display_name, u.role FROM audit_log a LEFT JOIN app_user u ON u.user_id=a.user_id ORDER BY a.audit_id DESC LIMIT ?',
        [limit],
      ),
    );
  }),
);
