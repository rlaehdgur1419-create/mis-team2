import { exec, q, tx } from '../../config/db.js';
import { emit } from '../../common/events.js';
import { nowSql } from '../../common/dday.js';
import { logAccess } from './consent.js';
import { purgeSensitive } from '../m05-screening/repo.js';
import type { ScopeItem } from './provider.js';

/**
 * 철회 즉시 파기 (FR-018, F-04): mydata_value 삭제 + 판정 스냅샷 민감 항목 파기. 동의·접근 이력은 보존.
 * items 미지정 → 전체 철회. reason 은 접근 이력의 범위 표기(기본: 항목 목록 또는 '전체')
 */
export async function revoke(userId: number, consentId: number, items?: ScopeItem[], reason?: string) {
  await tx(async (c) => {
    const now = nowSql();
    if (items?.length) {
      await exec(
        `UPDATE mydata_consent_scope SET revoked_at=?, agreed=FALSE WHERE consent_id=? AND scope_item IN (${items.map(() => '?').join(',')})`,
        [now, consentId, ...items],
        c,
      );
      await exec(`DELETE FROM mydata_value WHERE user_id=? AND scope_item IN (${items.map(() => '?').join(',')})`, [userId, ...items], c);
    } else {
      await exec("UPDATE mydata_consent SET consent_status='철회' WHERE consent_id=? AND user_id=?", [consentId, userId], c);
      await exec(
        'UPDATE mydata_consent_scope SET revoked_at=?, agreed=FALSE WHERE consent_id=? AND revoked_at IS NULL',
        [now, consentId],
        c,
      );
      await exec('DELETE FROM mydata_value WHERE user_id=?', [userId], c);
    }
    // 판정 스냅샷의 민감 항목 파기 — match_result 소유 모듈(M05) 함수로, 같은 트랜잭션에서 (SD_04 §3)
    await purgeSensitive(userId, c);
    await logAccess(userId, consentId, '철회', reason ?? items?.join(',') ?? '전체', c);
  });
}

/**
 * 동의 유효기간 만료 파기 (T106, spec Edge Case '동의 유효기간 만료', SC-002).
 * 철회와 같은 파기(민감값 삭제 + 판정 스냅샷 민감 항목 파기)를 하고, 접근 이력에 '유효기간 만료'로 남긴다.
 * 이후 재스크리닝과 재동의 안내 통지(M07)를 이벤트로 요청한다.
 */
export async function expireDue(today?: string) {
  const due = await q<{ consent_id: number; user_id: number }>(
    `SELECT consent_id, user_id FROM mydata_consent WHERE consent_status='동의' AND valid_until < ${today ? '?' : 'CURDATE()'}`,
    today ? [today] : [],
  );
  for (const d of due) {
    await revoke(d.user_id, d.consent_id, undefined, '유효기간 만료');
    emit('consent.expired', { userId: d.user_id, consentId: d.consent_id });
  }
  if (due.length) emit('rescreen.requested', { userIds: due.map((d) => d.user_id), reason: '동의 만료' });
  return { expired: due.length, consentIds: due.map((d) => d.consent_id) };
}
