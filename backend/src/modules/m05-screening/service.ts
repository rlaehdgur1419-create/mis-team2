import { q, one, tx } from '../../config/db.js';
import { HttpError } from '../../common/http.js';
import { dday } from '../../common/dday.js';
import { emit } from '../../common/events.js';
import { getProfile } from '../m03-profile/service.js';
import { mydataForScreening } from '../m04-mydata/service.js';
import { judge } from './rules.js';
import { replaceLatest, screenableRulesets } from './repo.js';
import { originalUri } from '../m01-collect/original.js';
import { incomeLimitFor, incomeOnlyFailure } from './incomeLimit.js';

/**
 * 스크리닝 (FR-019~021). 프로필(+동의된 마이데이터)로 현행 룰셋을 판정하고 우선순위로 정렬해 저장.
 */
export async function screen(userId: number) {
  const profile = await getProfile(userId);
  if (!profile?.matchable) throw new HttpError(422, '프로필 필수 항목을 먼저 채워 주세요', 'PROFILE_REQUIRED');
  const md = await mydataForScreening(userId);
  const subject = {
    age: profile.age,
    residence: profile.residence,
    householdSize: profile.householdSize,
    employmentType: profile.employmentType,
    incomeDecile: md.incomeDecile,
    housingType: md.housingType,
  };
  const sets = await screenableRulesets();
  const judged = sets.map((s) => ({ s, j: judge(s.rules, subject) }));
  // R2-14 우선순위: ① 소득 조건이 있고 내 소득분위로 신청 가능 ② 그 밖의 적합 ③ 조건 미확인 ④ 소득 조건만 안 맞음 ⑤ 그 밖의 부적합
  const tier = (x: (typeof judged)[number]) => {
    const inc = x.j.checks.filter((c) => c.type === '소득');
    if (x.j.fit === '적합') return inc.some((c) => c.outcome === '충족') ? 0 : 1;
    if (x.j.fit === '조건미확인') return 2;
    return x.j.failed.every((c) => c.type === '소득') ? 3 : 4;
  };
  const order = (x: (typeof judged)[number]) =>
    tier(x) * 1e6 +
    (x.s.verification_status === '검증됨' ? 0 : 1) * 1e5 +
    (dday(x.s.current_deadline) ?? 9999) +
    (['충남', '대전', '세종'].some((r) => x.s.region?.includes(r)) ? 0 : 0.5);
  judged.sort((a, b) => order(a) - order(b));
  const rows = judged.map((x, i) => ({
    policyId: x.s.policy_id,
    rulesetId: x.s.ruleset_id,
    fit: x.j.fit,
    rank: i + 1,
    cond: {
      rulesetVersion: x.s.version,
      profile: {
        age: subject.age,
        residence: subject.residence,
        householdSize: subject.householdSize,
        employmentType: subject.employmentType,
      },
      checks: x.j.checks.filter((c) => !c.sensitive),
    },
    sensitive: md.used.length ? { used: md.used, checks: x.j.checks.filter((c) => c.sensitive) } : null,
    unmet: x.j.unknown.map((u) => u.label).join(', ') || null,
  }));
  const ids = await tx((c) => replaceLatest(c, userId, rows));
  emit('matches.created', { matchIds: ids, userId });
  return listMatches(userId);
}

export async function listMatches(userId: number) {
  const rows = await q<any>(
    `SELECT v.*, p.title, p.agency, p.region, p.category, p.benefit_summary, p.current_deadline, p.apply_url, mr.cond_snapshot, mr.sensitive_snapshot,
      (SELECT dh.prev_deadline_date FROM deadline_history dh WHERE dh.policy_id=p.policy_id AND dh.change_type IN ('조기마감','수정공고','예산소진') ORDER BY dh.changed_at DESC LIMIT 1) AS prev_deadline,
      (SELECT ce.event_id FROM calendar_event ce WHERE ce.user_id=v.user_id AND ce.policy_id=p.policy_id AND ce.reg_status<>'취소' LIMIT 1) AS event_id
    FROM v_match_with_verification v JOIN policy p ON p.policy_id=v.policy_id JOIN match_result mr ON mr.match_id=v.match_id
    WHERE v.user_id=? ORDER BY v.priority_rank`,
    [userId],
  );
  const map = (r: any) => {
    const cond = JSON.parse(r.cond_snapshot ?? '{}');
    const sens = r.sensitive_snapshot ? JSON.parse(r.sensitive_snapshot) : null;
    const incomeFail = incomeOnlyFailure(r.fit_result, cond, sens);
    return {
      matchId: r.match_id,
      policyId: r.policy_id,
      title: r.title,
      agency: r.agency,
      region: r.region,
      category: r.category,
      benefit: r.benefit_summary,
      deadline: r.current_deadline,
      prevDeadline: r.prev_deadline,
      dday: dday(r.current_deadline),
      fit: r.fit_result,
      badge: r.badge,
      rulesetVersion: r.ruleset_version,
      unmet: r.unmet_conditions,
      failed: (cond.checks ?? []).filter((c: any) => c.outcome === '미충족').map((c: any) => c.label),
      eventId: r.event_id,
      applyUrl: r.apply_url,
      /** R2-14 내 소득분위로 신청 가능한 소득 조건 정책 */
      incomeFit: r.fit_result === '적합' && (sens?.checks ?? []).some((c: any) => c.type === '소득' && c.outcome === '충족'),
      /** R2-14 소득 조건만 맞지 않는 정책 — 정보는 보여 주고 신청 버튼에서 경고 */
      incomeLimit: incomeFail ? { required: incomeFail } : null,
      /** R2-11 결과 카드의 소득분위 안내 창에서 정책 조건 줄을 표시할 '소득 N분위 이하' (사용자 분위는 넣지 않음, FR-017) */
      incomeRequired: (sens?.checks ?? []).find((c: any) => c.type === '소득')?.label ?? null,
      screenedAt: r.screened_at,
    };
  };
  const all = rows.map(map);
  const matched = all.filter((m) => m.fit !== '부적합');
  const incomeLimited = all.filter((m) => m.incomeLimit);
  // 0건이면 유사 조건 정책(미충족 조건이 가장 적은 순)과 사유 (FR-020). 소득 제약 정책은 따로 보여 주므로 뺀다
  const similar = matched.length
    ? []
    : all
        .filter((m) => m.fit === '부적합' && !m.incomeLimit)
        .sort((a, b) => a.failed.length - b.failed.length)
        .slice(0, 5);
  return {
    screenedAt: all[0]?.screenedAt ?? null,
    total: all.length,
    matched,
    incomeLimited,
    similar,
    summary: {
      incomeFit: matched.filter((m) => m.incomeFit).length,
      incomeLimited: incomeLimited.length,
      fit: matched.filter((m) => m.fit === '적합').length,
      unknown: matched.filter((m) => m.fit === '조건미확인').length,
      verified: matched.filter((m) => m.badge === '검증됨').length,
      needsReview: matched.filter((m) => m.badge !== '검증됨').length,
      urgent: matched.filter((m) => m.dday != null && m.dday <= 7).length,
    },
  };
}

/** 근거: 원천 공고·룰 버전·근거 문장 (FR-024) */
export async function evidence(matchId: number, userId: number | null) {
  const m = await one<any>('SELECT * FROM match_result WHERE match_id=?', [matchId]);
  if (!m || (userId != null && m.user_id !== userId)) throw new HttpError(404, '매칭 결과를 찾을 수 없어요', 'NOT_FOUND');
  const rs = await one<any>(
    'SELECT rs.*, d.doc_id, d.raw_uri, d.file_type, d.revision_no, d.collected_at, d.raw_text FROM eligibility_ruleset rs JOIN announcement_doc d ON d.doc_id=rs.doc_id WHERE rs.ruleset_id=?',
    [m.ruleset_id],
  );
  const policy = await one<any>(
    'SELECT p.*, s.name AS source_name FROM policy p JOIN data_source s ON s.source_id=p.source_id WHERE p.policy_id=?',
    [m.policy_id],
  );
  const rules = await q<any>(
    'SELECT rule_id, rule_type, comparator, threshold_num, threshold_text, evidence_text FROM eligibility_rule WHERE ruleset_id=?',
    [m.ruleset_id],
  );
  const review = await one<any>(
    "SELECT rt.review_id, rt.task_status, rt.created_at FROM review_task rt WHERE rt.ruleset_id=? AND rt.task_status<>'완료' ORDER BY rt.review_id DESC LIMIT 1",
    [m.ruleset_id],
  );
  return {
    matchId,
    fit: m.fit_result,
    screenedAt: m.screened_at,
    incomeLimit: await incomeLimitFor(userId, m.policy_id),
    cond: JSON.parse(m.cond_snapshot ?? '{}'),
    policy: {
      id: policy.policy_id,
      title: policy.title,
      agency: policy.agency,
      source: policy.source_name,
      externalCode: policy.external_code,
      applyUrl: policy.apply_url,
    },
    doc: {
      uri: originalUri(rs.doc_id),
      fileType: rs.file_type,
      revision: rs.revision_no,
      collectedAt: rs.collected_at,
      excerpt: (rs.raw_text ?? '').slice(0, 600),
    },
    ruleset: {
      id: rs.ruleset_id,
      version: rs.version,
      status: rs.verification_status,
      confidence: rs.confidence_score,
      queuedAt: rs.queued_at,
      review,
    },
    rules,
  };
}
