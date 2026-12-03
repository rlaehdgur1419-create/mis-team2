import type { PoolConnection } from 'mysql2/promise';
import { exec, q } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';

/** 판정 시 룰셋 버전·조건을 고정 저장 (FR-023). 민감 항목은 sensitive_snapshot 으로 분리(F-04) */
export async function replaceLatest(
  c: PoolConnection,
  userId: number,
  rows: { policyId: number; rulesetId: number; fit: string; rank: number; cond: any; sensitive: any | null; unmet: string | null }[],
) {
  await exec('UPDATE match_result SET is_latest=FALSE WHERE user_id=? AND is_latest=TRUE', [userId], c);
  const ids: number[] = [];
  const now = nowSql();
  for (const r of rows) {
    const x = await exec(
      'INSERT INTO match_result (user_id, policy_id, ruleset_id, fit_result, priority_rank, cond_snapshot, sensitive_snapshot, unmet_conditions, is_latest, screened_at) VALUES (?,?,?,?,?,?,?,?,TRUE,?)',
      [
        userId,
        r.policyId,
        r.rulesetId,
        r.fit,
        r.rank,
        JSON.stringify(r.cond).slice(0, 2000),
        r.sensitive ? JSON.stringify(r.sensitive).slice(0, 1000) : null,
        r.unmet?.slice(0, 500) ?? null,
        now,
      ],
      c,
    );
    ids.push(x.insertId);
  }
  return ids;
}

export async function screenableRulesets() {
  // 보류 제외, 현행, 마감 전(또는 마감 미정) 정책만
  const rs =
    await q<any>(`SELECT rs.ruleset_id, rs.policy_id, rs.version, rs.verification_status, p.title, p.current_deadline, p.region, p.category
    FROM eligibility_ruleset rs JOIN policy p ON p.policy_id=rs.policy_id
    WHERE rs.is_current=TRUE AND rs.verification_status IN ('검증됨','검증필요') AND p.policy_status='반영'
      AND (p.current_deadline IS NULL OR p.current_deadline >= CURDATE())`);
  if (!rs.length) return [];
  const rules = await q<any>(
    `SELECT * FROM eligibility_rule WHERE ruleset_id IN (${rs.map(() => '?').join(',')})`,
    rs.map((r) => r.ruleset_id),
  );
  return rs.map((r) => ({ ...r, rules: rules.filter((x) => x.ruleset_id === r.ruleset_id) }));
}

/**
 * 판정 스냅샷의 민감 항목 파기 (FR-018, F-04). match_result 쓰기 소유는 M05 (SD_04 §3).
 * M04 철회·만료가 같은 트랜잭션(conn)으로 호출해 즉시 파기를 보장한다.
 */
export async function purgeSensitive(userId: number, c: PoolConnection) {
  await exec('UPDATE match_result SET sensitive_snapshot=NULL WHERE user_id=? AND sensitive_snapshot IS NOT NULL', [userId], c);
}
