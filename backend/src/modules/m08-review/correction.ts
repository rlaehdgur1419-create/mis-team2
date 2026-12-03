import { q, one, exec } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { emit } from '../../common/events.js';
import { recordGate, clearGate, audit } from '../m00-trace/service.js';

export interface CorrectionInput {
  ruleType: string;
  comparator: string | null;
  thresholdNum: number | null;
  thresholdText: string | null;
}

/**
 * 영향 정책 산출 (FR-035): 같은 유형·비교자·기준값의 규칙을 공유하는 현행 룰셋 정책.
 */
export async function affectedPolicies(policyId: number, c: CorrectionInput) {
  const base = await one<any>(
    `SELECT r.* FROM eligibility_rule r JOIN eligibility_ruleset rs ON rs.ruleset_id=r.ruleset_id
     WHERE rs.policy_id=? AND rs.is_current=TRUE AND r.rule_type=? ${c.comparator ? 'AND r.comparator=?' : ''} LIMIT 1`,
    [policyId, c.ruleType, ...(c.comparator ? [c.comparator] : [])],
  );
  const ids = new Set<number>([policyId]);
  if (base) {
    const rows = await q<any>(
      `SELECT DISTINCT rs.policy_id FROM eligibility_rule r JOIN eligibility_ruleset rs ON rs.ruleset_id=r.ruleset_id
       WHERE rs.is_current=TRUE AND r.rule_type=? AND (r.comparator <=> ?) AND (r.threshold_num <=> ?) AND (r.threshold_text <=> ?)`,
      [base.rule_type, base.comparator, base.threshold_num, base.threshold_text],
    );
    rows.forEach((r) => ids.add(r.policy_id));
  }
  const list = [...ids];
  const titles = await q<any>(`SELECT policy_id, title FROM policy WHERE policy_id IN (${list.map(() => '?').join(',')})`, list);
  return titles;
}

/** 보정 규칙 생성. 타 정책 영향 시 G4로 막고 '대기', 아니면 즉시 승인·반영 */
export async function createCorrection(verdictId: number, policyId: number, c: CorrectionInput, actorId: number) {
  const affected = await affectedPolicies(policyId, c);
  const content = `${c.ruleType} ${c.comparator ?? ''} ${c.thresholdNum ?? c.thresholdText ?? ''}`.trim();
  const r = await exec(
    `INSERT INTO correction_rule (verdict_id, policy_id, rule_type, comparator, threshold_num, threshold_text, content, affected_policy_cnt, affected_policies, approval_status)
     VALUES (?,?,?,?,?,?,?,?,?,'대기')`,
    [verdictId, policyId, c.ruleType, c.comparator, c.thresholdNum, c.thresholdText, content, affected.length, JSON.stringify(affected)],
  );
  if (affected.length > 1) {
    await recordGate('G4', 'correction', r.insertId, `보정 규칙이 ${affected.length}개 정책 판정에 영향 (UC8 E1)`);
    await audit('보정규칙생성(G4차단)', actorId, 'correction', r.insertId, content);
    return { correctionId: r.insertId, blocked: true, affected };
  }
  await approve(r.insertId, actorId);
  return { correctionId: r.insertId, blocked: false, affected };
}

export async function approve(correctionId: number, actorId: number) {
  const cr = await one<any>('SELECT * FROM correction_rule WHERE correction_id=?', [correctionId]);
  if (!cr || cr.approval_status === '승인') return null;
  const affected: { policy_id: number }[] = JSON.parse(cr.affected_policies ?? '[]');
  const ids = affected.map((a) => a.policy_id);
  await exec("UPDATE correction_rule SET approval_status='승인', approved_at=? WHERE correction_id=?", [nowSql(), correctionId]);
  await clearGate('G4', 'correction', correctionId, '행정 전문가 재검토');
  await audit('보정규칙승인', actorId, 'correction', correctionId, cr.content);
  // 룰셋 반영은 M02가 구독해서 하고, 반영이 끝나면 M02가 재스크리닝을 요청한다 (T105)
  emit('correction.approved', {
    correctionId,
    policyIds: ids,
    rule: { ruleType: cr.rule_type, comparator: cr.comparator, num: cr.threshold_num, text: cr.threshold_text },
    actorId,
  });
  return { approved: true, policies: ids };
}
