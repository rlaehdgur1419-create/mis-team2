import { Router } from 'express';
import { wrap } from '../../common/http.js';
import { one } from '../../config/db.js';

/**
 * 원문 공고 보기 — 수집 단계에서 원본(HWP·PDF)에서 추출해 저장한 공고 텍스트를 문서 형태로 보여준다.
 * 원천 파일 주소(announcement_doc.raw_uri)는 모의 커넥터가 만든 가상 주소라 실제로 열리지 않으므로,
 * 화면의 '원문 공고 파일' 링크는 이 페이지를 가리킨다. 공개 공고문이라 로그인 없이 열람 가능.
 */
export const originalUri = (docId: number | null | undefined) => (docId == null ? null : `/api/announcements/${docId}/original`);

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const originalRoutes = Router();

originalRoutes.get(
  '/announcements/:docId/original',
  wrap(async (req, res) => {
    const d = await one<any>(
      `SELECT d.doc_id, d.file_type, d.raw_text, d.revision_no, d.collect_status, d.collected_at,
              p.title, p.agency, p.region, p.external_code, p.apply_url, s.name AS source_name
       FROM announcement_doc d JOIN policy p ON p.policy_id=d.policy_id JOIN data_source s ON s.source_id=p.source_id
       WHERE d.doc_id=?`,
      [Number(req.params.docId)],
    );
    res.type('html');
    if (!d) return res.status(404).send(page('원문을 찾을 수 없어요', '<p class="empty">요청한 공고 원문이 없어요.</p>'));
    const collected = d.collected_at ? String(d.collected_at instanceof Date ? d.collected_at.toISOString() : d.collected_at).slice(0, 10) : '-';
    const body = d.raw_text
      ? `<pre>${esc(d.raw_text)}</pre>`
      : `<p class="empty">이 공고는 원문을 수집하지 못했어요(${esc(d.collect_status)}). 주관 기관 안내를 확인해 주세요.</p>`;
    res.send(
      page(
        `${d.title} — 공고 원문`,
        `<header>
          <p class="kicker">${esc(d.agency)} · ${esc(d.region)}</p>
          <h1>${esc(d.title)}</h1>
          <dl>
            <dt>출처</dt><dd>${esc(d.source_name)} (${esc(d.external_code)})</dd>
            <dt>원본 형식</dt><dd>${esc(d.file_type)} · 판본 ${esc(d.revision_no)}</dd>
            <dt>수집일</dt><dd>${esc(collected)}</dd>
          </dl>
        </header>
        <p class="note">원본 ${esc(d.file_type)} 파일에서 추출해 저장한 공고 내용이에요. 정확한 내용은 주관 기관의 공식 공고를 따라요.</p>
        <article>${body}</article>
        <footer>
          ${d.apply_url ? `<a class="btn" href="${esc(d.apply_url)}" target="_blank" rel="noopener">주관 기관에서 신청하기 ↗</a>` : ''}
          <button class="btn ghost" onclick="window.print()">인쇄 · PDF 저장</button>
        </footer>`,
      ),
    );
  }),
);

function page(title: string, inner: string) {
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
body{margin:0;background:#f4f5f7;color:#1f2329;font:15px/1.7 -apple-system,BlinkMacSystemFont,"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif}
main{max-width:760px;margin:32px auto;background:#fff;border:1px solid #e3e6ea;border-radius:12px;padding:36px 40px}
.kicker{margin:0;color:#5b6470;font-size:13px}h1{margin:4px 0 16px;font-size:24px;line-height:1.35}
dl{display:grid;grid-template-columns:88px 1fr;gap:4px 12px;margin:0;font-size:13px}dt{color:#5b6470}dd{margin:0}
.note{margin:20px 0;padding:10px 14px;background:#eef4ff;border-radius:8px;font-size:13px;color:#2b4a80}
pre{white-space:pre-wrap;word-break:keep-all;font:inherit;margin:0;padding:20px 0;border-top:1px solid #e3e6ea;border-bottom:1px solid #e3e6ea}
.empty{color:#5b6470}footer{display:flex;gap:8px;margin-top:20px}
.btn{display:inline-block;padding:9px 16px;border-radius:8px;border:1px solid #2f6fed;background:#2f6fed;color:#fff;text-decoration:none;font:inherit;font-size:14px;cursor:pointer}
.btn.ghost{background:#fff;color:#2f6fed}
@media print{body{background:#fff}main{border:0;margin:0;padding:0}footer,.note{display:none}}
@media (max-width:640px){main{margin:0;border-radius:0;padding:24px 20px}}
</style></head><body><main>${inner}</main></body></html>`;
}
