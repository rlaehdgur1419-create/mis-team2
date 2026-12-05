import { exec, q, tx } from '../../config/db.js';
import { encrypt, decrypt } from '../../common/crypto.js';
import { nowSql } from '../../common/dday.js';
import { recordGate, clearGate, audit } from '../m00-trace/service.js';
import { activeConsent, grant, logAccess } from './consent.js';
import { mockProvider, band, type ScopeItem } from './provider.js';
import { selfIncomeDecile, selfIncomeView } from './selfIncome.js';

/** 동의 후 연동 (FR-016·017). 동의 항목이 없으면 G3 기록 후 폴백 안내 */
export async function consentAndFetch(userId: number, items: ScopeItem[]) {
  if (!items.length) {
    const gateId = await recordGate('G3', 'consent', userId, '마이데이터 수집 동의 항목이 없어요 (BR-MYD-01)');
    return {
      ok: false as const,
      gate: {
        gateEventId: gateId,
        code: 'G3',
        reason: '마이데이터 수집 동의 항목이 없어요 (BR-MYD-01)',
        releaser: '본인 동의',
        fallback: '프로필만으로 계속',
      },
    };
  }
  const consentId = await tx((c) => grant(c, userId, items));
  await clearGate('G3', 'consent', userId, '본인 동의');
  try {
    await logAccess(userId, consentId, '전송요구', items.join(','));
    const data = await mockProvider.fetch(userId, items);
    const now = nowSql();
    for (const it of items) {
      const v = data[it];
      if (v == null) continue;
      // BR-MYD-01 (트리거 이관): agreed=TRUE 인 범위만 저장
      await exec(
        `INSERT INTO mydata_value (user_id, consent_id, scope_item, value_enc, value_band, received_at)
        SELECT ?,?,?,?,?,? FROM mydata_consent_scope WHERE consent_id=? AND scope_item=? AND agreed=TRUE
        ON DUPLICATE KEY UPDATE consent_id=VALUES(consent_id), value_enc=VALUES(value_enc), value_band=VALUES(value_band), received_at=VALUES(received_at), value_source='마이데이터'`,
        [userId, consentId, it, encrypt(v), band(it, v), now, consentId, it],
      );
    }
    await audit('마이데이터연동', userId, 'consent', consentId, items.join(','));
    return { ok: true as const, consentId, fallback: false };
  } catch (e: any) {
    // 연동 실패 폴백: 프로필만으로 계속 (사유는 감사 로그에만, 응답에는 노출하지 않음)
    await audit('마이데이터연동실패', userId, 'consent', consentId, String(e?.message ?? e));
    return { ok: true as const, consentId, fallback: true };
  }
}

/** G3 폴백 선택 기록: 차단 이력은 남기되 사용자가 우회를 선택 */
export async function chooseFallback(userId: number) {
  await recordGate('G3', 'consent', userId, '마이데이터 미동의 — 프로필만으로 매칭 (폴백)');
  await audit('마이데이터폴백선택', userId, 'consent', userId);
}

/** 마스킹 열람 — 열람 이력 기록 (FR-046) */
export async function maskedView(userId: number) {
  const consent = await activeConsent(userId);
  const values = await q<any>('SELECT scope_item, value_masked, received_at, value_source FROM v_mydata_masked WHERE user_id=?', [userId]);
  if (consent) await logAccess(userId, consent.consentId, '열람');
  const history = await q<any>(
    'SELECT access_type, scope_item, occurred_at FROM consent_access_log WHERE user_id=? ORDER BY access_id DESC LIMIT 20',
    [userId],
  );
  const gate =
    (await q<any>("SELECT reason FROM gate_event WHERE gate_code='G3' AND subject_id=? AND released_at IS NULL", [userId]))[0] ?? null;
  return {
    consent,
    values: values.map((v) => ({ item: v.scope_item, masked: v.value_masked, receivedAt: v.received_at, source: v.value_source })),
    selfIncome: await selfIncomeView(userId),
    history,
    gate,
  };
}

/** M05 판정용 — 유효한 동의 범위의 값만 복호화 (메모리 내 사용, 응답에 노출하지 않음) */
export async function mydataForScreening(userId: number) {
  const rows = await q<any>(
    `SELECT mv.scope_item, mv.value_enc FROM mydata_value mv
     JOIN v_mydata_masked m ON m.mydata_id=mv.mydata_id WHERE mv.user_id=?`,
    [userId],
  );
  const out: { incomeDecile: number | null; housingType: string | null; used: string[] } = {
    incomeDecile: null,
    housingType: null,
    used: [],
  };
  for (const r of rows) {
    const v = decrypt(r.value_enc);
    if (r.scope_item === '소득분위') out.incomeDecile = Number(v);
    if (r.scope_item === '주거형태') out.housingType = v;
    out.used.push(r.scope_item);
  }
  // R2-12: 본인이 직접 입력한 연소득이 있으면 그 값으로 다시 계산한 분위를 먼저 쓴다
  const self = await selfIncomeDecile(userId);
  if (self != null) {
    out.incomeDecile = self;
    out.used = [...out.used.filter((u) => u !== '소득분위'), '소득분위(직접 입력)'];
  }
  return out;
}
