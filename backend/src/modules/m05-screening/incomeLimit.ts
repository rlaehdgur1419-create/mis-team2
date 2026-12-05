/**
 * 소득분위 제약 판단 (R2-14). 내 소득분위가 정책의 소득 조건을 넘는지 확인한다.
 * 신청 버튼을 누를 때 경고창을 띄우는 데 쓴다. 분위는 구간(두 분위 묶음)으로만 내보낸다 (FR-017).
 */
import { q } from '../../config/db.js';
import { mydataForScreening } from '../m04-mydata/service.js';
import { band } from '../m04-mydata/provider.js';
import { checkRule, type Rule } from './rules.js';

export interface IncomeLimit {
  /** 정책 조건 표기 (예: '소득 4분위 이하') */
  required: string;
  /** 내 소득분위 구간 (예: '5–6분위') */
  myBand: string;
}

/** 현행 룰셋의 소득 조건을 지금 내 소득분위로 판정한다. 제약이 없거나 소득을 모르면 null */
export async function incomeLimitFor(userId: number | null, policyId: number): Promise<IncomeLimit | null> {
  if (userId == null) return null;
  const rules = await q<Rule>(
    `SELECT r.* FROM eligibility_rule r JOIN eligibility_ruleset rs ON rs.ruleset_id=r.ruleset_id
     WHERE rs.policy_id=? AND rs.is_current=TRUE AND r.rule_type='소득'`,
    [policyId],
  );
  if (!rules.length) return null;
  const md = await mydataForScreening(userId);
  if (md.incomeDecile == null) return null;
  const failed = rules
    .map((r) => checkRule(r, { age: null, residence: null, householdSize: null, employmentType: null, incomeDecile: md.incomeDecile }))
    .find((c) => c.outcome === '미충족');
  return failed ? { required: failed.label, myBand: band('소득분위', String(md.incomeDecile)) } : null;
}

/** 판정 스냅샷에서: 소득 조건만 맞지 않아 부적합이 된 경우 그 조건 표기 */
export function incomeOnlyFailure(fit: string, cond: any, sensitive: any): string | null {
  if (fit !== '부적합' || !sensitive?.checks) return null;
  const nonSensFailed = (cond?.checks ?? []).some((c: any) => c.outcome === '미충족');
  const sensFailed = (sensitive.checks as any[]).filter((c) => c.outcome === '미충족');
  if (nonSensFailed || !sensFailed.length || sensFailed.some((c) => c.type !== '소득')) return null;
  return sensFailed.map((c) => c.label).join(', ');
}
