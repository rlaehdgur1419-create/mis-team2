/** HWP/PDF 텍스트 추출 (T048). 수집 단계에서 텍스트 레이어를 raw_text로 보관하며, 없으면 파싱 실패 → 보류 */
export function parseDoc(doc: { raw_text: string | null; file_type: string }): { ok: true; text: string } | { ok: false; reason: string } {
  const t = doc.raw_text ?? '';
  if (!t.trim() || t.startsWith('[스캔본')) return { ok: false, reason: `${doc.file_type} 텍스트 레이어 없음(스캔본) — 파싱 실패` };
  return { ok: true, text: t };
}
