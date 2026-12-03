import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { q, one } from '../config/db.js';
import { HttpError } from '../common/http.js';

export interface AuthUser {
  userId: number;
  role: string;
  name: string;
  partnerId: number | null;
  perms: Set<string>;
  isAdmin: boolean;
}
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/* ---------- RBAC 권한 캐시 (역할→권한). 권한 변경 시 invalidate ---------- */
let cache: { at: number; map: Map<string, Set<string>>; admin: Set<string> } | null = null;
export function invalidateRbac() {
  cache = null;
}
async function rbac() {
  if (cache && Date.now() - cache.at < 30_000) return cache;
  const rows = await q<{ role_code: string; perm_code: string }>('SELECT role_code, perm_code FROM rbac_role_permission');
  const roles = await q<{ role_code: string; is_admin: number }>('SELECT role_code, is_admin FROM rbac_role');
  const map = new Map<string, Set<string>>();
  for (const r of roles) map.set(r.role_code, new Set());
  for (const r of rows) map.get(r.role_code)?.add(r.perm_code);
  cache = { at: Date.now(), map, admin: new Set(roles.filter((r) => r.is_admin).map((r) => r.role_code)) };
  return cache;
}
export async function permsOf(role: string) {
  const c = await rbac();
  return { perms: c.map.get(role) ?? new Set<string>(), isAdmin: c.admin.has(role) };
}

export function signToken(userId: number) {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: '12h' });
}

/** 토큰이 있으면 사용자 로드(역할은 매 요청 DB 기준 → 역할 변경 즉시 반영) */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return next();
  try {
    const p = jwt.verify(h.slice(7), env.JWT_SECRET) as unknown as { sub: number };
    const u = await one<any>('SELECT user_id, role, display_name, partner_id, is_active FROM app_user WHERE user_id=?', [p.sub]);
    if (u && u.is_active) {
      const { perms, isAdmin } = await permsOf(u.role);
      req.user = { userId: u.user_id, role: u.role, name: u.display_name, partnerId: u.partner_id, perms, isAdmin };
    }
  } catch {
    /* 만료·위조 토큰 → 비로그인 취급 */
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, '로그인이 필요해요', 'UNAUTHENTICATED'));
  next();
}

/** 권한 가드: 나열한 권한 중 하나라도 있으면 통과 (FR-003) */
export function requirePerm(...codes: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, '로그인이 필요해요', 'UNAUTHENTICATED'));
    if (!codes.some((c) => req.user!.perms.has(c)))
      return next(new HttpError(403, '이 기능을 사용할 권한이 없어요', 'FORBIDDEN', { required: codes }));
    next();
  };
}
