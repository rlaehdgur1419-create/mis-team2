import { env } from '../../config/env.js';

export interface ExtractedRule {
  rule_type: string;
  comparator: string | null;
  threshold_num: number | null;
  threshold_text: string | null;
  evidence_text: string;
}
export interface Extraction {
  rules: ExtractedRule[];
  deadline: string | null;
  documents: string[];
  confidence: number;
  missing: string[];
  engine: string;
}

/**
 * 규칙 기반 추출기 — ANTHROPIC_API_KEY 미설정 시 기본 엔진.
 * 공고문의 정형 문구(만 N세 이상 M세 이하, N분위 이하 …)에서 조건과 근거 문장을 뽑는다.
 */
export function heuristicExtract(text: string): Extraction {
  const rules: ExtractedRule[] = [];
  const line = (re: RegExp) => text.split('\n').find((l) => re.test(l)) ?? '';
  let m;
  if ((m = text.match(/만\s*(\d+)세\s*이상\s*(\d+)세\s*이하/))) {
    const ev = line(/세\s*이상/);
    rules.push({ rule_type: '나이', comparator: '>=', threshold_num: +m[1], threshold_text: null, evidence_text: ev });
    rules.push({ rule_type: '나이', comparator: '<=', threshold_num: +m[2], threshold_text: null, evidence_text: ev });
  }
  if ((m = text.match(/거주요건:\s*(.+?)에\s*주민등록/)))
    rules.push({ rule_type: '거주', comparator: 'IN', threshold_num: null, threshold_text: m[1].trim(), evidence_text: line(/거주요건/) });
  if ((m = text.match(/소득\s*(\d+)분위\s*이하/)))
    rules.push({ rule_type: '소득', comparator: '<=', threshold_num: +m[1], threshold_text: null, evidence_text: line(/분위/) });
  if ((m = text.match(/가구원\s*(\d+)인\s*이하/)))
    rules.push({ rule_type: '가구원수', comparator: '<=', threshold_num: +m[1], threshold_text: null, evidence_text: line(/가구원/) });
  if ((m = text.match(/대상 고용형태:\s*(.+)/)))
    rules.push({
      rule_type: '고용형태',
      comparator: 'IN',
      threshold_num: null,
      threshold_text: m[1].trim(),
      evidence_text: line(/고용형태/),
    });
  if ((m = text.match(/주거형태:\s*(.+)/)))
    rules.push({
      rule_type: '주거형태',
      comparator: 'IN',
      threshold_num: null,
      threshold_text: m[1].trim(),
      evidence_text: line(/주거형태/),
    });
  const dl = text.match(/신청기간:.*?~\s*(\d{4}-\d{2}-\d{2})/);
  const docs = (text.match(/제출서류:\s*(.+)/)?.[1] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const missing: string[] = [];
  if (!rules.some((r) => r.rule_type === '나이')) missing.push('나이');
  if (!rules.some((r) => r.rule_type === '거주')) missing.push('거주');
  if (!dl) missing.push('마감');
  // 단서 조항(별도 공고·변경 가능)이 있으면 추출 규칙이 최종 자격과 다를 수 있다 → 신뢰도 감점
  const hedged = /별도\s*공고|달라질\s*수\s*있|추후\s*(안내|공지)/.test(text);
  const confidence = Math.max(0.3, Math.min(0.97, 0.95 - missing.length * 0.18 - (hedged ? 0.25 : 0) + (rules.length >= 4 ? 0.02 : 0)));
  return { rules, deadline: dl?.[1] ?? null, documents: docs, confidence: Number(confidence.toFixed(3)), missing, engine: 'heuristic' };
}

/** Claude API 추출 (T049) — 키가 있을 때만. 실패하면 규칙 기반으로 대체 */
export async function extract(text: string): Promise<Extraction> {
  if (!env.ANTHROPIC_API_KEY) return heuristicExtract(text);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5',
        max_tokens: 1500,
        system: '너는 청년정책 공고문에서 자격요건을 구조화하는 추출기다. JSON만 출력한다.',
        messages: [
          {
            role: 'user',
            content: `공고문:\n${text}\n\n다음 JSON 형식으로 답하라: {"rules":[{"rule_type":"나이|소득|거주|가구원수|고용형태|주거형태","comparator":">=|<=|=|IN","threshold_num":number|null,"threshold_text":string|null,"evidence_text":"근거 원문 문장"}],"deadline":"YYYY-MM-DD|null","documents":["서류"],"confidence":0~1,"missing":["누락 필수항목(나이·거주·마감)"]}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j: any = await r.json();
    const txt = j.content?.find((c: any) => c.type === 'text')?.text ?? '';
    const parsed = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
    return { ...parsed, engine: 'claude' };
  } catch (e: any) {
    console.warn('[m02] Claude 추출 실패, 규칙 기반으로 대체:', e.message);
    return heuristicExtract(text);
  }
}
