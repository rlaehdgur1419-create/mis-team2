import { q, one, exec } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { HttpError } from '../../common/http.js';
import { emit } from '../../common/events.js';
import { audit } from '../m00-trace/service.js';
import { createCorrection, type CorrectionInput } from './correction.js';
import { originalUri } from '../m01-collect/original.js';

export async function queue(status?: string) {
  const counts = await q<any>('SELECT * FROM v_review_queue');
  const tasks =
    await q<any>(`SELECT rt.*, rs.policy_id, rs.version, rs.verification_status, rs.confidence_score, p.title, p.region, p.current_deadline,
      (SELECT reason FROM gate_event g WHERE g.gate_code='G1' AND g.subject_type='ruleset' AND g.subject_id=rt.ruleset_id AND g.released_at IS NULL LIMIT 1) AS g1_reason
     FROM review_task rt JOIN eligibility_ruleset rs ON rs.ruleset_id=rt.ruleset_id JOIN policy p ON p.policy_id=rs.policy_id
     WHERE ${status === 'done' ? "rt.task_status='완료'" : "rt.task_status<>'완료'"}
     ORDER BY rt.requested DESC, (rs.verification_status='보류') DESC, rt.created_at ASC LIMIT 100`);
  const corrections = await q<any>(
    `SELECT cr.*, p.title FROM correction_rule cr LEFT JOIN policy p ON p.policy_id=cr.policy_id WHERE cr.approval_status='대기' ORDER BY cr.correction_id DESC`,
  );
  const [stat] = await q<any>(`SELECT
      (SELECT COUNT(*) FROM review_verdict WHERE DATE(decided_at)=CURDATE()) AS today_done,
      (SELECT COUNT(*) FROM review_verdict WHERE verdict='오매칭') AS mismatch_total,
      (SELECT COUNT(*) FROM review_verdict) AS verdict_total`);
  return { counts, tasks, corrections, stat };
}

/** 검수 상세: 원문 대조용 공고 텍스트·규칙, 정기표본이면 범주값만 마스킹한 사용자 조건(C7) */
export async function detail(reviewId: number) {
  const t = await one<any>('SELECT * FROM review_task WHERE review_id=?', [reviewId]);
  if (!t) throw new HttpError(404, '검수 건을 찾을 수 없어요', 'NOT_FOUND');
  const rs = await one<any>(
    `SELECT rs.*, p.title, p.agency, p.region, p.external_code, d.raw_text, d.raw_uri, d.file_type, d.doc_id
     FROM eligibility_ruleset rs JOIN policy p ON p.policy_id=rs.policy_id JOIN announcement_doc d ON d.doc_id=rs.doc_id WHERE rs.ruleset_id=?`,
    [t.ruleset_id],
  );
  const rules = await q<any>('SELECT * FROM eligibility_rule WHERE ruleset_id=?', [t.ruleset_id]);
  let sample = null;
  if (t.match_id) {
    const m = await one<any>('SELECT fit_result, cond_snapshot FROM match_result WHERE match_id=?', [t.match_id]);
    const cond = JSON.parse(m?.cond_snapshot ?? '{}');
    const p = cond.profile ?? {};
    sample = {
      fit: m?.fit_result,
      userCond: `${p.age}세/${p.employmentType}/${(p.residence ?? '').split(' ').pop()}`,
      checks: cond.checks ?? [],
    };
  }
  const verdicts = await q<any>(
    'SELECT v.*, u.display_name FROM review_verdict v JOIN app_user u ON u.user_id=v.expert_id WHERE v.review_id=? ORDER BY v.verdict_id DESC',
    [reviewId],
  );
  const gate = await one<any>("SELECT * FROM v_open_gate WHERE gate_code='G1' AND subject_type='ruleset' AND subject_id=?", [t.ruleset_id]);
  if (t.task_status === '미검증') await exec("UPDATE review_task SET task_status='검토중' WHERE review_id=?", [reviewId]);
  return { task: t, ruleset: rs && { ...rs, raw_uri: originalUri(rs.doc_id) }, rules, sample, verdicts, gate };
}

export interface VerdictInput {
  reviewId: number;
  verdict: '적합' | '오매칭' | '보류';
  reason?: string | null;
  correction?: CorrectionInput | null;
  reextract?: boolean;
}

/**
 * 판정 기록 (FR-033·034, F-12).
 * 룰셋 전이(검증됨·재추출)는 M02 소유라서 이벤트로 넘긴다(T105). 응답 시점에는 룰셋이 아직 바뀌지 않았을 수 있다.
 */
export async function decide(expertId: number, expertName: string, b: VerdictInput) {
  const t = await one<any>(
    'SELECT rt.*, rs.policy_id, rs.doc_id FROM review_task rt JOIN eligibility_ruleset rs ON rs.ruleset_id=rt.ruleset_id WHERE rt.review_id=?',
    [b.reviewId],
  );
  if (!t) throw new HttpError(404, '검수 건을 찾을 수 없어요', 'NOT_FOUND');
  if (t.task_status === '완료') throw new HttpError(409, '이미 판정이 끝난 건이에요', 'DONE');
  if (b.verdict === '오매칭' && !b.reason?.trim())
    throw new HttpError(400, '오매칭은 사유를 꼭 적어 주세요 (BR-REV-01)', 'REASON_REQUIRED');
  const v = await exec('INSERT INTO review_verdict (review_id, expert_id, verdict, mismatch_reason, decided_at) VALUES (?,?,?,?,?)', [
    b.reviewId,
    expertId,
    b.verdict,
    b.reason ?? null,
    nowSql(),
  ]);
  await audit(`검수판정:${b.verdict}`, expertId, 'review', b.reviewId, b.reason ?? undefined);
  const result: any = { verdictId: v.insertId, verdict: b.verdict };
  if (b.verdict === '적합') {
    await exec(
      "UPDATE review_task SET task_status='완료' WHERE review_id=? OR (ruleset_id=? AND sample_type='미검증큐' AND task_status<>'완료')",
      [b.reviewId, t.ruleset_id],
    );
    emit('review.verified', { rulesetId: t.ruleset_id, actor: `행정 전문가 ${expertName}`, actorId: expertId });
    result.feedback = 'review.verified';
  } else if (b.verdict === '보류') {
    await exec("UPDATE review_task SET task_status='보류' WHERE review_id=?", [b.reviewId]);
  } else {
    if (b.correction) result.correction = await createCorrection(v.insertId, t.policy_id, b.correction, expertId);
    await exec("UPDATE review_task SET task_status='완료' WHERE review_id=?", [b.reviewId]);
    if (b.reextract) {
      emit('review.reextract', { docId: t.doc_id, actorId: expertId });
      result.reextract = { queued: true };
    }
  }
  return result;
}

/** «검수 요청 보내기» (C6, 운영자 → 전문가). 직접 해제가 아니라 요청 표시만 */
export async function request(rulesetId: number, userId: number, cancel = false) {
  const r = await exec("UPDATE review_task SET requested=? WHERE ruleset_id=? AND task_status<>'완료'", [!cancel, rulesetId]);
  if (!r.affectedRows) throw new HttpError(404, '대기 중인 검수 건이 없어요', 'NOT_FOUND');
  await audit(cancel ? '검수요청취소' : '검수요청', userId, 'ruleset', rulesetId);
  return { requested: !cancel };
}
