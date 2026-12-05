/**
 * 원문 링크 전수 확인 (R2-6, FR-206c, SC-205) — 읽기 전용.
 * 현재 판본이 있는 정책마다 /api/announcements/{doc_id}/original 을 열어 200이 아닌 것을 출력한다.
 *
 * 실행: cd backend && npx tsx scripts/check-original-links.ts [도메인]   (기본 https://p12.sumzip.com)
 * 종료 코드: 실패가 있으면 1
 */
import { q } from '../src/config/db.js';

const base = (process.argv[2] ?? 'https://p12.sumzip.com').replace(/\/$/, '');

const rows = await q<{ policy_id: number; title: string; doc_id: number }>(
  `SELECT p.policy_id, p.title, rs.doc_id FROM policy p
   JOIN eligibility_ruleset rs ON rs.policy_id=p.policy_id AND rs.is_current=TRUE ORDER BY p.policy_id`,
);
const [{ n: noCurrent }] = await q<{ n: number }>(
  `SELECT COUNT(*) n FROM policy p WHERE NOT EXISTS
     (SELECT 1 FROM eligibility_ruleset rs WHERE rs.policy_id=p.policy_id AND rs.is_current=TRUE)`,
);

let ok = 0;
const failed: string[] = [];
for (const r of rows) {
  const url = `${base}/api/announcements/${r.doc_id}/original`;
  let status = 0;
  try {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    status = res.status;
    const type = res.headers.get('content-type') ?? '';
    if (status === 200 && !type.includes('text/html')) status = -1; // 문서 페이지가 아님
  } catch {
    status = 0;
  }
  if (status === 200) ok++;
  else failed.push(`  ✗ policy ${r.policy_id} doc ${r.doc_id} → ${status === -1 ? 'HTML 아님' : status || '연결 실패'} · ${r.title}`);
}

console.log(`[원문 링크] ${base}`);
console.log(
  `  확인 ${rows.length}건 · 성공 ${ok} · 실패 ${failed.length} · 현재 판본 없는 정책 ${noCurrent}건(해설 화면은 '해설 준비 중' 안내)`,
);
if (failed.length) console.log(failed.join('\n'));
process.exit(failed.length ? 1 : 0);
