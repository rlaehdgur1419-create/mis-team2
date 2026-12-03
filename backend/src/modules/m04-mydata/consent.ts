import type { PoolConnection } from 'mysql2/promise';
import { exec, one, q, pool } from '../../config/db.js';
import { addDays, nowSql, ymd } from '../../common/dday.js';
import { cfg } from '../../common/settings.js';
import { SCOPE_ITEMS, type ScopeItem } from './provider.js';

type Conn = PoolConnection | typeof pool;

export async function logAccess(
  userId: number,
  consentId: number | null,
  type: '동의' | '전송요구' | '열람' | '철회',
  scope: string | null = null,
  c: Conn = pool,
) {
  await exec(
    'INSERT INTO consent_access_log (user_id, consent_id, access_type, scope_item, occurred_at) VALUES (?,?,?,?,?)',
    [userId, consentId, type, scope, nowSql()],
    c,
  );
}

export async function activeConsent(userId: number) {
  const c = await one<any>(
    "SELECT * FROM mydata_consent WHERE user_id=? AND consent_status='동의' AND (valid_until IS NULL OR valid_until>=CURDATE()) ORDER BY consent_id DESC LIMIT 1",
    [userId],
  );
  if (!c) return null;
  const scopes = await q<any>('SELECT scope_item, agreed, revoked_at FROM mydata_consent_scope WHERE consent_id=?', [c.consent_id]);
  return {
    consentId: c.consent_id,
    consentedAt: c.consented_at,
    validUntil: c.valid_until,
    scopes: scopes.map((s) => ({ item: s.scope_item, agreed: !!s.agreed && !s.revoked_at, revokedAt: s.revoked_at })),
  };
}

/** 항목별 동의 — 기본값 해제, 선택한 항목만 agreed (FR-015) */
export async function grant(c: PoolConnection, userId: number, items: ScopeItem[]) {
  await exec("UPDATE mydata_consent SET consent_status='철회' WHERE user_id=? AND consent_status='동의'", [userId], c);
  const r = await exec(
    'INSERT INTO mydata_consent (user_id, consent_status, consented_at, valid_until) VALUES (?,?,?,?)',
    [userId, '동의', nowSql(), ymd(addDays(new Date(), cfg().CONSENT_VALID_DAYS))],
    c,
  );
  for (const it of SCOPE_ITEMS)
    await exec('INSERT INTO mydata_consent_scope (consent_id, scope_item, agreed) VALUES (?,?,?)', [r.insertId, it, items.includes(it)], c);
  await logAccess(userId, r.insertId, '동의', items.join(','), c);
  return r.insertId;
}
