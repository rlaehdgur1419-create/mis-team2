/**
 * 연소득 직접 입력 (R2-12). 마이데이터 사업자 연동 없이 본인이 가구 연소득을 입력하면
 * 기준 중위소득으로 소득분위를 다시 계산해 스크리닝에 쓴다. 값은 암호화해 저장하고 화면에는 구간·마스킹으로만 보낸다 (FR-017).
 */
import { exec, one, tx } from '../../config/db.js';
import { encrypt, decrypt } from '../../common/crypto.js';
import { nowSql } from '../../common/dday.js';
import { clampHousehold, decileOfAnnual, MEDIAN_YEAR } from '../../common/medianIncome.js';
import { band } from './provider.js';
import { activeConsent, grant, logAccess } from './consent.js';

async function householdOf(userId: number) {
  const p = await one<any>('SELECT household_size FROM user_profile WHERE user_id=?', [userId]);
  return { size: clampHousehold(p?.household_size), fromProfile: p?.household_size != null };
}

/** 판정용 — 복호화한 연소득과 다시 계산한 분위 (메모리 내 사용, 응답에 노출하지 않음) */
export async function selfIncomeDecile(userId: number): Promise<number | null> {
  const r = await one<any>('SELECT annual_income_enc FROM self_income WHERE user_id=?', [userId]);
  if (!r) return null;
  return decileOfAnnual(Number(decrypt(r.annual_income_enc)), (await householdOf(userId)).size);
}

/** '연 3,●●●만 원'처럼 앞자리만 남기고 가린다 */
function maskAmount(won: number) {
  const man = Math.floor(won / 10_000);
  const s = man.toLocaleString('ko-KR');
  return `연 ${s[0]}${s.slice(1).replace(/\d/g, '●')}만 원`;
}

/** 화면용 — 구간·마스킹만 */
export async function selfIncomeView(userId: number) {
  const r = await one<any>('SELECT annual_income_enc, entered_at FROM self_income WHERE user_id=?', [userId]);
  if (!r) return null;
  const won = Number(decrypt(r.annual_income_enc));
  const hh = await householdOf(userId);
  const decile = decileOfAnnual(won, hh.size);
  // 연동된 정보(마이데이터 소득분위)에 지금 값이 반영돼 있는지: 직접 입력 출처이고, 같은 분위이며, 입력 이후에 연동됨
  const linkedRow = await one<any>(
    `SELECT mv.value_enc, mv.received_at FROM mydata_value mv JOIN v_mydata_masked m ON m.mydata_id=mv.mydata_id
     WHERE mv.user_id=? AND mv.scope_item='소득분위' AND mv.value_source='직접입력'`,
    [userId],
  );
  return {
    masked: maskAmount(won),
    band: band('소득분위', String(decile)),
    linked: !!linkedRow && Number(decrypt(linkedRow.value_enc)) === decile && String(linkedRow.received_at) >= String(r.entered_at),
    linkedBefore: !!linkedRow,
    householdSize: hh.size,
    householdFromProfile: hh.fromProfile,
    medianYear: MEDIAN_YEAR,
    enteredAt: r.entered_at,
  };
}

export async function saveSelfIncome(userId: number, annualIncome: number) {
  await exec(
    `INSERT INTO self_income (user_id, annual_income_enc, entered_at) VALUES (?,?,?)
     ON DUPLICATE KEY UPDATE annual_income_enc=VALUES(annual_income_enc), entered_at=VALUES(entered_at)`,
    [userId, encrypt(String(Math.round(annualIncome))), nowSql()],
  );
}

/**
 * R2-13 직접 입력한 연소득으로 계산한 소득분위를 마이데이터 '연동된 정보'에 반영한다.
 * - 유효한 동의가 있으면 소득분위 항목 동의만 켠다(다른 항목 동의는 그대로)
 * - 유효한 동의가 없으면 소득분위만 동의한 새 동의를 만든다 (버튼을 누른 것이 본인 동의)
 */
export async function linkSelfIncome(userId: number) {
  const decile = await selfIncomeDecile(userId);
  if (decile == null) return { ok: false as const };
  const existing = await activeConsent(userId);
  await tx(async (c) => {
    let consentId = existing?.consentId;
    if (!consentId) consentId = await grant(c, userId, ['소득분위']);
    else if (!existing!.scopes.find((s) => s.item === '소득분위')?.agreed) {
      await exec(
        "UPDATE mydata_consent_scope SET agreed=TRUE, revoked_at=NULL WHERE consent_id=? AND scope_item='소득분위'",
        [consentId],
        c,
      );
      await logAccess(userId, consentId, '동의', '소득분위', c);
    }
    await exec(
      `INSERT INTO mydata_value (user_id, consent_id, scope_item, value_enc, value_band, received_at, value_source)
       VALUES (?,?,'소득분위',?,?,?,'직접입력')
       ON DUPLICATE KEY UPDATE consent_id=VALUES(consent_id), value_enc=VALUES(value_enc), value_band=VALUES(value_band),
         received_at=VALUES(received_at), value_source='직접입력'`,
      [userId, consentId, encrypt(String(decile)), band('소득분위', String(decile)), nowSql()],
      c,
    );
    await logAccess(userId, consentId, '전송요구', '소득분위(직접 입력)', c);
  });
  return { ok: true as const };
}

/** 직접 입력값 삭제 — 그 값으로 연동한 마이데이터 소득분위도 함께 파기한다 */
export async function deleteSelfIncome(userId: number) {
  await tx(async (c) => {
    await exec('DELETE FROM self_income WHERE user_id=?', [userId], c);
    await exec("DELETE FROM mydata_value WHERE user_id=? AND scope_item='소득분위' AND value_source='직접입력'", [userId], c);
  });
}
