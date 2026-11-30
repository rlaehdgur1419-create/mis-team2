/**
 * 룰 판별 엔진 (FR-019, F-02·F-03). 순수 함수 — DB 접근 없음.
 * 결과: 충족 / 미충족 / 미확인(데이터 없음)
 */
export interface Rule {
  rule_id: number;
  rule_type: string;
  comparator: string | null;
  threshold_num: number | null;
  threshold_text: string | null;
  evidence_text?: string | null;
}
export interface Subject {
  age: number | null;
  residence: string | null;
  householdSize: number | null;
  employmentType: string | null;
  incomeDecile?: number | null;
  housingType?: string | null;
}
export type Outcome = '충족' | '미충족' | '미확인';
export interface RuleCheck {
  ruleId: number;
  type: string;
  label: string;
  outcome: Outcome;
  sensitive: boolean;
}

const SENSITIVE = new Set(['소득', '주거형태']);

function cmpNum(v: number, c: string | null, t: number | null): boolean {
  if (t == null) return true;
  switch (c) {
    case '>=':
      return v >= t;
    case '<=':
      return v <= t;
    case '=':
      return v === t;
    default:
      return true;
  }
}
function inList(v: string, list: string | null): boolean {
  if (!list) return true;
  const items = list
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.includes('전국')) return true;
  return items.some((i) => v.includes(i) || i.includes(v));
}
export function ruleLabel(r: Rule): string {
  const t = r.threshold_text,
    n = r.threshold_num;
  switch (r.rule_type) {
    case '나이':
      return r.comparator === '>=' ? `만 ${n}세 이상` : r.comparator === '<=' ? `만 ${n}세 이하` : `나이 ${r.comparator} ${n}`;
    case '소득':
      return r.comparator === '<=' ? `소득 ${n}분위 이하` : `소득 ${r.comparator} ${n}분위`;
    case '거주':
      return `거주지 ${t}`;
    case '가구원수':
      return r.comparator === '<=' ? `가구원 ${n}명 이하` : r.comparator === '>=' ? `가구원 ${n}명 이상` : `가구원 ${n}명`;
    case '고용형태':
      return `고용형태 ${t}`;
    case '주거형태':
      return `주거형태 ${t}`;
    default:
      return r.rule_type;
  }
}

export function checkRule(r: Rule, s: Subject): RuleCheck {
  let outcome: Outcome;
  const num = (v: number | null | undefined) => (v == null ? '미확인' : cmpNum(v, r.comparator, r.threshold_num) ? '충족' : '미충족');
  const txt = (v: string | null | undefined) => (v == null ? '미확인' : inList(v, r.threshold_text) ? '충족' : '미충족');
  switch (r.rule_type) {
    case '나이':
      outcome = num(s.age);
      break;
    case '가구원수':
      outcome = num(s.householdSize);
      break;
    case '소득':
      outcome = num(s.incomeDecile);
      break;
    case '거주':
      outcome = txt(s.residence);
      break;
    case '고용형태':
      outcome = txt(s.employmentType);
      break;
    case '주거형태':
      outcome = txt(s.housingType);
      break;
    default:
      outcome = '미확인';
  }
  return { ruleId: r.rule_id, type: r.rule_type, label: ruleLabel(r), outcome, sensitive: SENSITIVE.has(r.rule_type) };
}

export function judge(rules: Rule[], s: Subject) {
  const checks = rules.map((r) => checkRule(r, s));
  const failed = checks.filter((c) => c.outcome === '미충족');
  const unknown = checks.filter((c) => c.outcome === '미확인');
  const fit = failed.length ? '부적합' : unknown.length ? '조건미확인' : '적합';
  return { fit: fit as '적합' | '부적합' | '조건미확인', checks, failed, unknown };
}
