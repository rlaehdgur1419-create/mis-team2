import { q, one, exec, tx } from '../../config/db.js';
import { env } from '../../config/env.js';
import { nowSql, dday } from '../../common/dday.js';
import { HttpError } from '../../common/http.js';
import { audit } from '../m00-trace/service.js';
import { originalUri } from '../m01-collect/original.js';
import { incomeLimitFor } from '../m05-screening/incomeLimit.js';

interface Gen {
  summary: string;
  checklist: string[];
}

/** 규칙 기반 쉬운 해설 — 공고문 정형 문구를 해요체로 풀어 쓴다 */
function heuristic(text: string, title: string, benefit: string | null): Gen | null {
  if (!text || text.startsWith('[스캔본')) return null;
  const get = (re: RegExp) => text.match(re)?.[1]?.trim();
  const age = text.match(/만\s*(\d+)세\s*이상\s*(\d+)세\s*이하/);
  const lines: string[] = [];
  lines.push(`${title}은(는) ${benefit ?? '지원'}을 받을 수 있는 정책이에요.`);
  if (age) lines.push(`만 ${age[1]}세부터 ${age[2]}세까지 신청할 수 있어요.`);
  const res = get(/거주요건:\s*(.+?)에\s*주민등록/);
  if (res) lines.push(`${res}에 주소지가 있어야 해요.`);
  const inc = get(/소득\s*(\d+)분위\s*이하/);
  if (inc) lines.push(`가구 소득이 ${inc}분위 이하여야 해요.`);
  const hh = get(/가구원\s*(\d+)인\s*이하/);
  if (hh) lines.push(`가구원이 ${hh}명 이하인 가구가 대상이에요.`);
  const emp = get(/대상 고용형태:\s*(.+)/);
  if (emp) lines.push(`${emp.replace(/,/g, '·')} 상태인 분이 대상이에요.`);
  const house = get(/주거형태:\s*(.+)/);
  if (house) lines.push(`${house.replace(/,/g, '·')}에 살고 있어야 해요.`);
  const period = get(/신청기간:\s*(.+)/);
  if (period) lines.push(`신청 기간은 ${period}이에요.`);
  const docs = (get(/제출서류:\s*(.+)/) ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const checklist = [...docs.map((d) => `${d} 준비하기`), '신청 자격(나이·거주지) 다시 확인하기', '온라인 신청서 작성 후 제출하기'];
  return { summary: lines.join('\n'), checklist };
}

async function viaClaude(text: string): Promise<Gen | null> {
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5',
        max_tokens: 1200,
        system: '청년 정책 공고를 청년이 이해하기 쉬운 해요체로 요약한다. JSON만 출력.',
        messages: [
          { role: 'user', content: `공고문:\n${text}\n\n{"summary":"5문장 이내 해요체 요약","checklist":["준비 항목"]} 형식으로 답하라.` },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) return null;
    const j: any = await r.json();
    const t = j.content?.find((c: any) => c.type === 'text')?.text ?? '';
    return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
  } catch {
    return null;
  }
}

/** 해설 생성 (FR-025·026): 판본(doc)별 재사용, 실패 시 '요약 미제공' + 원문 링크 */
export async function compose(policyId: number, userId: number | null) {
  const p = await one<any>(
    `SELECT p.*, rs.verification_status, d.doc_id, d.raw_text, d.raw_uri, d.revision_no FROM policy p
     JOIN eligibility_ruleset rs ON rs.policy_id=p.policy_id AND rs.is_current=TRUE JOIN announcement_doc d ON d.doc_id=rs.doc_id WHERE p.policy_id=?`,
    [policyId],
  );
  if (!p) throw new HttpError(404, '정책을 찾을 수 없어요', 'NOT_FOUND');
  let ex = await one<any>('SELECT * FROM policy_explanation WHERE doc_id=?', [p.doc_id]);
  const reused = !!ex;
  if (!ex) {
    const gen = (env.ANTHROPIC_API_KEY ? await viaClaude(p.raw_text) : null) ?? heuristic(p.raw_text ?? '', p.title, p.benefit_summary);
    await tx(async (c) => {
      const r = await exec(
        'INSERT INTO policy_explanation (policy_id, doc_id, summary_text, gen_status, cached_at) VALUES (?,?,?,?,?)',
        [policyId, p.doc_id, gen?.summary ?? null, gen ? '성공' : '실패', nowSql()],
        c,
      );
      for (const [i, label] of (gen?.checklist ?? []).entries())
        await exec(
          'INSERT INTO explanation_checklist_item (explanation_id, seq, label) VALUES (?,?,?)',
          [r.insertId, i + 1, label.slice(0, 200)],
          c,
        );
    });
    ex = await one<any>('SELECT * FROM policy_explanation WHERE doc_id=?', [p.doc_id]);
    await audit('해설생성', userId, 'policy', policyId, ex.gen_status);
  }
  const items = await q<any>('SELECT seq, label FROM explanation_checklist_item WHERE explanation_id=? ORDER BY seq', [ex.explanation_id]);
  return {
    explanationId: ex.explanation_id,
    policyId,
    title: p.title,
    agency: p.agency,
    benefit: p.benefit_summary,
    deadline: p.current_deadline,
    dday: dday(p.current_deadline),
    category: p.category,
    region: p.region,
    verification: p.verification_status,
    status: ex.gen_status,
    summary: ex.summary_text,
    checklist: items.map((i) => i.label),
    reused,
    revision: p.revision_no,
    /** R2-6 available: 원문 텍스트가 있을 때만 화면에 원문 링크를 그린다 (FR-206d) */
    original: { uri: originalUri(p.doc_id), available: !!p.raw_text, applyUrl: p.apply_url, text: p.raw_text },
    /** R2-14 내 소득분위로는 신청이 어려우면 { required, myBand } — 신청 버튼에서 경고창 */
    incomeLimit: await incomeLimitFor(userId, policyId),
  };
}
