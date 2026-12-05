import type { PoolConnection } from 'mysql2/promise';
import { q, one, exec, tx } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { cfg } from '../../common/settings.js';
import { emit, on } from '../../common/events.js';
import { recordGate, clearGate, audit } from '../m00-trace/service.js';
import { parseDoc } from './parser.js';
import { extract, type ExtractedRule } from './llm.js';
import { originalUri } from '../m01-collect/original.js';

/**
 * 룰셋 생성 (FR-008~011, FR-021). 판본마다 새 버전, 정책당 현행 1개.
 * 상태 전이 (T102 결정 A — 코드를 명세에 맞춤):
 *  - 신뢰도 ≥ 임계 && 필수(나이·거주·마감) 충족 → '검증됨' (queued_at 없음, G1 없음)
 *  - 신뢰도 미달이지만 필수 충족(판정 가능)       → '검증필요' (노출 + 검수 큐 자동 등록, G1 없음)
 *  - 필수 누락 또는 파싱 실패                     → '보류' + G1
 * overrideRules: 전문가 수정(F-12)·보정 규칙 반영 시 직접 지정한 규칙 → '검증됨'
 */
export async function composeRuleset(docId: number, opts: { overrideRules?: ExtractedRule[]; actorId?: number } = {}) {
  const doc = await one<any>('SELECT * FROM announcement_doc WHERE doc_id=?', [docId]);
  if (!doc) throw new Error('doc not found');
  const parsed = parseDoc(doc);
  let rules: ExtractedRule[] = [],
    confidence = 0,
    missing: string[] = [],
    deadline: string | null = null,
    engine = 'none',
    reason = '';
  if (opts.overrideRules) {
    rules = opts.overrideRules;
    confidence = 1;
    engine = 'expert';
  } else if (!parsed.ok) {
    reason = parsed.reason;
    missing = ['나이', '거주', '마감'];
  } else {
    const ex = await extract(parsed.text);
    ({ rules, confidence, missing, deadline, engine } = ex);
  }
  const complete = parsed.ok && missing.length === 0;
  const confident = confidence >= cfg().EXTRACT_CONFIDENCE_MIN;
  const status = opts.overrideRules ? '검증됨' : !complete ? '보류' : confident ? '검증됨' : '검증필요';
  const rulesetId = await tx(async (c) => {
    const v = await one<any>('SELECT COALESCE(MAX(version),0)+1 AS v FROM eligibility_ruleset WHERE policy_id=?', [doc.policy_id], c);
    await exec('UPDATE eligibility_ruleset SET is_current=FALSE WHERE policy_id=? AND is_current=TRUE', [doc.policy_id], c);
    const r = await exec(
      'INSERT INTO eligibility_ruleset (policy_id, doc_id, version, verification_status, confidence_score, deadline_date, queued_at, is_current) VALUES (?,?,?,?,?,?,?,TRUE)',
      [doc.policy_id, docId, v.v, status, confidence, deadline, status === '검증됨' ? null : nowSql()],
      c,
    );
    for (const rule of rules) await insertRule(c, r.insertId, rule);
    return r.insertId;
  });
  if (status === '보류') {
    const why =
      reason ||
      `필수항목 누락: ${missing.join('·')} · 추출 신뢰도 ${confidence.toFixed(2)} (임계 ${cfg().EXTRACT_CONFIDENCE_MIN}) · 자동 룰셋화 보류 (BR-EXT-02)`;
    await recordGate('G1', 'ruleset', rulesetId, why);
  }
  await audit('룰셋생성', opts.actorId ?? null, 'ruleset', rulesetId, `${engine} · ${status} · conf ${confidence}`);
  emit('ruleset.composed', { rulesetId, policyId: doc.policy_id, status });
  return { rulesetId, status, confidence, missing, engine };
}

async function insertRule(c: PoolConnection, rulesetId: number, r: ExtractedRule) {
  await exec(
    'INSERT INTO eligibility_rule (ruleset_id, rule_type, comparator, threshold_num, threshold_text, evidence_text) VALUES (?,?,?,?,?,?)',
    [rulesetId, r.rule_type, r.comparator, r.threshold_num, r.threshold_text, r.evidence_text?.slice(0, 500) ?? null],
    c,
  );
}

/** 검수 '적합' → 검증됨 전이 + G1 해제 (FR-034, 트리거 이관) */
export async function markVerified(rulesetId: number, actor: string) {
  const rs = await one<any>('SELECT policy_id, verification_status FROM eligibility_ruleset WHERE ruleset_id=?', [rulesetId]);
  if (!rs) return;
  await exec("UPDATE eligibility_ruleset SET verification_status='검증됨' WHERE ruleset_id=?", [rulesetId]);
  await clearGate('G1', 'ruleset', rulesetId, actor);
  emit('ruleset.verified', { rulesetId, policyId: rs.policy_id });
  emit('rescreen.requested', { policyIds: [rs.policy_id], reason: '전문가 검증 완료' });
}

/** 보정 규칙 반영(G4 승인 후) — 영향 정책들의 현행 룰셋을 보정값으로 새 버전 생성 */
export async function applyCorrection(
  policyIds: number[],
  ruleType: string,
  comparator: string | null,
  num: number | null,
  text: string | null,
  actorId: number,
) {
  for (const pid of policyIds) {
    const cur = await one<any>('SELECT ruleset_id, doc_id FROM eligibility_ruleset WHERE policy_id=? AND is_current=TRUE', [pid]);
    if (!cur) continue;
    const rules = await q<any>(
      'SELECT rule_type, comparator, threshold_num, threshold_text, evidence_text FROM eligibility_rule WHERE ruleset_id=?',
      [cur.ruleset_id],
    );
    const kept = rules.filter((r) => r.rule_type !== ruleType);
    const sameType = rules.filter((r) => r.rule_type === ruleType);
    const patched =
      sameType.length > 1 && comparator
        ? sameType.map((r) => (r.comparator === comparator ? { ...r, threshold_num: num, threshold_text: text } : r))
        : [{ rule_type: ruleType, comparator, threshold_num: num, threshold_text: text, evidence_text: '전문가 보정 규칙' }];
    await composeRuleset(cur.doc_id, { overrideRules: [...kept, ...patched], actorId });
  }
}

export async function getRuleset(id: number) {
  const rs = await one<any>(
    `SELECT rs.*, p.title, d.raw_text, d.raw_uri, d.file_type FROM eligibility_ruleset rs JOIN policy p ON p.policy_id=rs.policy_id JOIN announcement_doc d ON d.doc_id=rs.doc_id WHERE rs.ruleset_id=?`,
    [id],
  );
  if (!rs) return null;
  const rules = await q<any>('SELECT * FROM eligibility_rule WHERE ruleset_id=?', [id]);
  const versions = await q<any>(
    'SELECT ruleset_id, version, verification_status, confidence_score, is_current, created_at FROM eligibility_ruleset WHERE policy_id=? ORDER BY version DESC',
    [rs.policy_id],
  );
  // R2-6 raw_uri는 모의 커넥터의 가상 주소라 열리지 않는다 → 수집한 원문 페이지 주소로 바꿔 내려준다 (FR-206b)
  return { ...rs, raw_uri: originalUri(rs.doc_id), rules, versions };
}

/** 환류 처리 실패는 판정을 되돌리지 않고 M00 감사 로그에 남긴다 (T105) */
async function feedback(actorId: number | null, target: string, id: number, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e: any) {
    console.error(`[m02] 환류 실패 ${target}#${id}:`, e);
    await audit('환류실패', actorId, target, id, String(e?.message ?? e).slice(0, 200));
  }
}

export function registerExtractSubscribers() {
  on('collect.completed', async ({ docIds }) => {
    for (const d of docIds) await composeRuleset(d);
  });
  // M08 → M02 환류 (SD_04 §6·§8, T105)
  on('review.verified', ({ rulesetId, actor, actorId }) => feedback(actorId, 'ruleset', rulesetId, () => markVerified(rulesetId, actor)));
  on('review.reextract', ({ docId, actorId }) => feedback(actorId, 'doc', docId, () => composeRuleset(docId, { actorId })));
  on('correction.approved', ({ correctionId, policyIds, rule, actorId }) =>
    feedback(actorId, 'correction', correctionId, async () => {
      await applyCorrection(policyIds, rule.ruleType, rule.comparator, rule.num, rule.text, actorId);
      emit('rescreen.requested', { policyIds, reason: '판별 규칙 보정' });
    }),
  );
}

export { clearGate };
