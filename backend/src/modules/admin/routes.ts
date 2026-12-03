import { Router } from 'express';
import { z } from 'zod';
import { wrap, HttpError } from '../../common/http.js';
import { requirePerm, invalidateRbac } from '../../middleware/auth.js';
import { q, one, exec, tx } from '../../config/db.js';
import { decrypt, maskEmail } from '../../common/crypto.js';
import { audit } from '../m00-trace/service.js';
import { updateAccount } from '../m03-profile/service.js';
import { SETTING_DEFS, cfg, defaultsOf, overrides, refreshSettings, type SettingKey } from '../../common/settings.js';

/** RBAC 관리 — 사용자 역할 부여·계정 활성화·역할별 권한 매트릭스 */
export const adminRoutes = Router();

adminRoutes.get(
  '/admin/users',
  requirePerm('admin:users'),
  wrap(async (req, res) => {
    const role = typeof req.query.role === 'string' && req.query.role ? req.query.role : null;
    const kw = typeof req.query.q === 'string' && req.query.q ? `%${req.query.q}%` : null;
    const rows = await q<any>(
      `SELECT u.user_id, u.login_id, u.display_name, u.role, u.email_enc, u.partner_id, u.is_active, u.promo_consent, u.created_at, u.last_login_at,
      p.name AS partner_name, up.matchable_flag FROM app_user u LEFT JOIN partner p ON p.partner_id=u.partner_id LEFT JOIN user_profile up ON up.user_id=u.user_id
     WHERE 1=1 ${role ? 'AND u.role=?' : ''} ${kw ? 'AND (u.login_id LIKE ? OR u.display_name LIKE ?)' : ''} ORDER BY u.user_id`,
      [...(role ? [role] : []), ...(kw ? [kw, kw] : [])],
    );
    const counts = await q<any>('SELECT role, COUNT(*) AS cnt FROM app_user GROUP BY role');
    res.json({ users: rows.map(({ email_enc, ...r }) => ({ ...r, email: maskEmail(decrypt(email_enc)) })), counts });
  }),
);

adminRoutes.patch(
  '/admin/users/:id',
  requirePerm('admin:users'),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const b = z
      .object({
        role: z.enum(['청년', '전문가', '운영자', '제휴사']).optional(),
        isActive: z.boolean().optional(),
        partnerId: z.number().int().nullable().optional(),
      })
      .parse(req.body);
    const u = await one<any>('SELECT * FROM app_user WHERE user_id=?', [id]);
    if (!u) throw new HttpError(404, '사용자를 찾을 수 없어요', 'NOT_FOUND');
    if (id === req.user!.userId && ((b.role && b.role !== u.role) || b.isActive === false))
      throw new HttpError(422, '자기 자신의 역할·활성 상태는 바꿀 수 없어요', 'SELF');
    const role = b.role ?? u.role;
    const partnerId = b.partnerId !== undefined ? b.partnerId : u.partner_id;
    if (role === '제휴사' && !partnerId) throw new HttpError(422, '제휴사 역할은 소속 제휴 조직을 지정해야 해요', 'PARTNER_REQUIRED');
    await updateAccount(id, { role, isActive: Boolean(b.isActive ?? u.is_active), partnerId });
    await audit('권한변경', req.user!.userId, 'user', id, `${u.role}→${role}${b.isActive !== undefined ? ` · 활성=${b.isActive}` : ''}`);
    res.json({ ok: true });
  }),
);

adminRoutes.get(
  '/admin/roles',
  requirePerm('admin:roles', 'admin:users'),
  wrap(async (_req, res) => {
    const roles = await q<any>(
      `SELECT r.*, (SELECT COUNT(*) FROM app_user u WHERE u.role=r.role_code) AS user_cnt FROM rbac_role r ORDER BY FIELD(r.role_code,'운영자','전문가','제휴사','청년')`,
    );
    const perms = await q<any>('SELECT * FROM rbac_permission ORDER BY category, perm_code');
    const grants = await q<any>('SELECT role_code, perm_code FROM rbac_role_permission');
    const partners = await q<any>('SELECT * FROM partner ORDER BY partner_id');
    res.json({ roles, perms, grants, partners });
  }),
);

adminRoutes.put(
  '/admin/roles/:code/permissions',
  requirePerm('admin:roles'),
  wrap(async (req, res) => {
    const code = String(req.params.code);
    const { perms } = z.object({ perms: z.array(z.string()) }).parse(req.body);
    const role = await one<any>('SELECT * FROM rbac_role WHERE role_code=?', [code]);
    if (!role) throw new HttpError(404, '역할을 찾을 수 없어요', 'NOT_FOUND');
    if (role.is_admin && !(perms.includes('admin:roles') && perms.includes('admin:users')))
      throw new HttpError(422, '관리자 역할에서 권한 관리 권한은 뺄 수 없어요 (잠금 방지)', 'LOCKOUT');
    const valid = new Set((await q<any>('SELECT perm_code FROM rbac_permission')).map((p) => p.perm_code));
    const bad = perms.filter((p) => !valid.has(p));
    if (bad.length) throw new HttpError(400, `알 수 없는 권한: ${bad.join(', ')}`, 'UNKNOWN_PERM');
    const before = (await q<any>('SELECT perm_code FROM rbac_role_permission WHERE role_code=?', [code])).map((r) => r.perm_code);
    await tx(async (c) => {
      await exec('DELETE FROM rbac_role_permission WHERE role_code=?', [code], c);
      for (const p of perms) await exec('INSERT INTO rbac_role_permission (role_code, perm_code) VALUES (?,?)', [code, p], c);
    });
    invalidateRbac();
    const added = perms.filter((p) => !before.includes(p)),
      removed = before.filter((p) => !perms.includes(p));
    await audit('역할권한변경', req.user!.userId, 'role', null, `${code}: +[${added.join(',')}] -[${removed.join(',')}]`);
    res.json({ ok: true, added, removed });
  }),
);

/* ---------- 운영 설정 (T110) — 쓰기 소유: admin, 변경마다 감사 기록 ---------- */
adminRoutes.get(
  '/admin/settings',
  requirePerm('admin:roles'),
  wrap(async (_req, res) => {
    await refreshSettings();
    const cur = cfg() as Record<string, unknown>;
    const def = defaultsOf() as Record<string, unknown>;
    const ov = new Map(overrides().map((r) => [r.setting_key, r]));
    res.json({
      settings: Object.entries(SETTING_DEFS).map(([key, d]) => ({
        key,
        label: d.label,
        owner: d.owner,
        value: cur[key],
        default: def[key],
        overridden: ov.has(key),
        updatedAt: ov.get(key)?.updated_at ?? null,
      })),
    });
  }),
);
adminRoutes.put(
  '/admin/settings/:key',
  requirePerm('admin:roles'),
  wrap(async (req, res) => {
    const key = String(req.params.key) as SettingKey;
    const def = SETTING_DEFS[key];
    if (!def) throw new HttpError(404, '없는 설정이에요', 'NOT_FOUND');
    const parsed = def.schema.safeParse((req.body ?? {}).value);
    if (!parsed.success) throw new HttpError(422, `값이 올바르지 않아요: ${parsed.error.issues[0]?.message ?? ''}`, 'INVALID');
    const before = JSON.stringify((cfg() as Record<string, unknown>)[key]);
    const value = JSON.stringify(parsed.data);
    await exec(
      'INSERT INTO app_setting (setting_key, setting_value, updated_at, updated_by) VALUES (?,?,NOW(),?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value), updated_at=VALUES(updated_at), updated_by=VALUES(updated_by)',
      [key, value, req.user!.userId],
    );
    await refreshSettings();
    await audit('설정변경', req.user!.userId, 'setting', null, `${key}: ${before} → ${value}`);
    res.json({ ok: true, key, value: parsed.data });
  }),
);
adminRoutes.delete(
  '/admin/settings/:key',
  requirePerm('admin:roles'),
  wrap(async (req, res) => {
    const key = String(req.params.key) as SettingKey;
    if (!SETTING_DEFS[key]) throw new HttpError(404, '없는 설정이에요', 'NOT_FOUND');
    await exec('DELETE FROM app_setting WHERE setting_key=?', [key]);
    await refreshSettings();
    await audit('설정기본값복원', req.user!.userId, 'setting', null, key);
    res.json({ ok: true, key, value: (cfg() as Record<string, unknown>)[key] });
  }),
);
