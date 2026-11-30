/**
 * M00 공통추적 — 게이트·감사 기록의 유일한 쓰기 지점 (FR-041·FR-046).
 * 불변식: 이 모듈은 다른 모듈을 import/호출하지 않는다.
 */
import type { PoolConnection } from 'mysql2/promise';
import { exec, one, q, pool } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';

export type GateCode = 'G0' | 'G1' | 'G2' | 'G3' | 'G4' | 'G5';
export type SubjectType = 'policy' | 'ruleset' | 'profile' | 'consent' | 'correction' | 'aggregate' | 'source';

export const GATE_META: Record<GateCode, { name: string; releaser: string; screen: string }> = {
  G0: { name: '수집 실패 → 이번 주기 연기', releaser: '자동 (다음 주기 재개)', screen: 'S0' },
  G1: { name: '추출 미검증 → 자동 룰셋화 보류', releaser: '행정 전문가 검수 판정', screen: 'S0 · S6' },
  G2: { name: '프로필 필수항목 미충족', releaser: '본인 재입력', screen: 'S1' },
  G3: { name: '마이데이터 미동의', releaser: '본인 동의', screen: 'S2' },
  G4: { name: '보정 규칙 타 정책 영향', releaser: '행정 전문가 재검토', screen: 'S6' },
  G5: { name: '비식별 표본 부족', releaser: '자동 (표본 누적 후 재평가)', screen: 'S7' },
};

/** 같은 대상의 같은 게이트가 열려 있으면 사유만 갱신(중복 방지) */
export async function recordGate(
  code: GateCode,
  subjectType: SubjectType,
  subjectId: number,
  reason: string,
  conn: PoolConnection | typeof pool = pool,
) {
  const open = await one<any>(
    'SELECT gate_event_id FROM gate_event WHERE gate_code=? AND subject_type=? AND subject_id=? AND released_at IS NULL',
    [code, subjectType, subjectId],
    conn,
  );
  if (open) {
    await exec('UPDATE gate_event SET reason=? WHERE gate_event_id=?', [reason, open.gate_event_id], conn);
    return open.gate_event_id as number;
  }
  const r = await exec(
    'INSERT INTO gate_event (gate_code, subject_type, subject_id, reason, raised_at) VALUES (?,?,?,?,?)',
    [code, subjectType, subjectId, reason, nowSql()],
    conn,
  );
  return r.insertId;
}

export async function clearGate(
  code: GateCode,
  subjectType: SubjectType,
  subjectId: number,
  actor: string,
  conn: PoolConnection | typeof pool = pool,
) {
  const r = await exec(
    'UPDATE gate_event SET released_at=?, release_actor=? WHERE gate_code=? AND subject_type=? AND subject_id=? AND released_at IS NULL',
    [nowSql(), actor, code, subjectType, subjectId],
    conn,
  );
  return r.affectedRows;
}

export async function audit(
  action: string,
  userId: number | null,
  targetType?: string,
  targetId?: number | null,
  detail?: string,
  externalExport = false,
  conn: PoolConnection | typeof pool = pool,
) {
  await exec(
    'INSERT INTO audit_log (user_id, action, target_type, target_id, detail, external_export, occurred_at) VALUES (?,?,?,?,?,?,?)',
    [userId, action, targetType ?? null, targetId ?? null, detail?.slice(0, 500) ?? null, externalExport, nowSql()],
    conn,
  );
}

export async function openGates(codes?: GateCode[]) {
  const where = codes?.length ? `WHERE gate_code IN (${codes.map(() => '?').join(',')})` : '';
  return q(`SELECT * FROM v_open_gate ${where} ORDER BY raised_at DESC`, codes ?? []);
}

export async function gateHistory(limit = 50) {
  return q('SELECT * FROM gate_event ORDER BY COALESCE(released_at, raised_at) DESC LIMIT ?', [limit]);
}

/** 역추적: 대상의 게이트·감사 이력 */
export async function trace(type: string, id: number) {
  const gates = await q('SELECT * FROM gate_event WHERE subject_type=? AND subject_id=? ORDER BY raised_at DESC', [type, id]);
  const audits = await q(
    'SELECT a.*, u.display_name FROM audit_log a LEFT JOIN app_user u ON u.user_id=a.user_id WHERE target_type=? AND target_id=? ORDER BY occurred_at DESC LIMIT 100',
    [type, id],
  );
  return { gates, audits };
}
