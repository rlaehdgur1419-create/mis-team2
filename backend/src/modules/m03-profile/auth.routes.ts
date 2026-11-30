import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, exec } from '../../config/db.js';
import { HttpError, wrap } from '../../common/http.js';
import { encrypt, emailHash, maskEmail, decrypt } from '../../common/crypto.js';
import { nowSql } from '../../common/dday.js';
import { signToken, requireAuth, permsOf } from '../../middleware/auth.js';
import { audit } from '../m00-trace/service.js';

export const authRoutes = Router();

const signupSchema = z.object({
  loginId: z.string().regex(/^[a-z0-9_.-]{4,30}$/, '아이디는 영문 소문자·숫자 4~30자예요'),
  password: z.string().min(8, '비밀번호는 8자 이상이에요').max(72),
  name: z.string().min(1).max(30),
  email: z.string().email('이메일 형식이 아니에요'),
});

async function userPayload(userId: number) {
  const u = await one<any>(
    'SELECT u.user_id, u.login_id, u.role, u.display_name, u.email_enc, u.partner_id, u.promo_consent, p.name AS partner_name, r.name AS role_name FROM app_user u LEFT JOIN partner p ON p.partner_id=u.partner_id JOIN rbac_role r ON r.role_code=u.role WHERE u.user_id=?',
    [userId],
  );
  const { perms, isAdmin } = await permsOf(u.role);
  return {
    userId: u.user_id,
    loginId: u.login_id,
    role: u.role,
    roleName: u.role_name,
    name: u.display_name,
    emailMasked: maskEmail(decrypt(u.email_enc)),
    partnerId: u.partner_id,
    partnerName: u.partner_name,
    promoConsent: !!u.promo_consent,
    isAdmin,
    permissions: [...perms].sort(),
  };
}

/** 가입은 항상 '청년' 역할로만 (다른 역할은 운영자가 부여, FR-001·FR-003) */
authRoutes.post(
  '/auth/signup',
  wrap(async (req, res) => {
    const b = signupSchema.parse(req.body);
    if (await one('SELECT 1 FROM app_user WHERE login_id=?', [b.loginId]))
      throw new HttpError(409, '이미 사용 중인 아이디예요', 'DUPLICATE');
    if (await one('SELECT 1 FROM app_user WHERE email_hash=?', [emailHash(b.email)]))
      throw new HttpError(409, '이미 가입된 이메일이에요', 'DUPLICATE');
    const r = await exec('INSERT INTO app_user (role, login_id, password_hash, display_name, email_enc, email_hash) VALUES (?,?,?,?,?,?)', [
      '청년',
      b.loginId,
      await bcrypt.hash(b.password, 10),
      b.name,
      encrypt(b.email),
      emailHash(b.email),
    ]);
    await audit('회원가입', r.insertId, 'user', r.insertId);
    res.status(201).json({ token: signToken(r.insertId), user: await userPayload(r.insertId) });
  }),
);

authRoutes.post(
  '/auth/login',
  wrap(async (req, res) => {
    const b = z.object({ loginId: z.string().min(1), password: z.string().min(1) }).parse(req.body);
    const u = await one<any>('SELECT user_id, password_hash, is_active FROM app_user WHERE login_id=?', [b.loginId.trim()]);
    if (!u || !(await bcrypt.compare(b.password, u.password_hash)))
      throw new HttpError(401, '아이디 또는 비밀번호가 맞지 않아요', 'BAD_CREDENTIALS');
    if (!u.is_active) throw new HttpError(403, '비활성화된 계정이에요. 운영자에게 문의해 주세요', 'INACTIVE');
    await exec('UPDATE app_user SET last_login_at=? WHERE user_id=?', [nowSql(), u.user_id]);
    await audit('로그인', u.user_id, 'user', u.user_id);
    res.json({ token: signToken(u.user_id), user: await userPayload(u.user_id) });
  }),
);

authRoutes.post(
  '/auth/logout',
  requireAuth,
  wrap(async (req, res) => {
    await audit('로그아웃', req.user!.userId, 'user', req.user!.userId);
    res.json({ ok: true });
  }),
);

authRoutes.get(
  '/auth/me',
  requireAuth,
  wrap(async (req, res) => {
    res.json({ user: await userPayload(req.user!.userId) });
  }),
);

/** F-05 제휴 홍보 수신 동의 토글 */
authRoutes.patch(
  '/auth/me/promo-consent',
  requireAuth,
  wrap(async (req, res) => {
    const { consent } = z.object({ consent: z.boolean() }).parse(req.body);
    await exec('UPDATE app_user SET promo_consent=? WHERE user_id=?', [consent, req.user!.userId]);
    await audit(consent ? '홍보수신동의' : '홍보수신거부', req.user!.userId, 'user', req.user!.userId);
    res.json({ user: await userPayload(req.user!.userId) });
  }),
);
