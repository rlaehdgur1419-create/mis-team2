import { exec, tx } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { logAccess } from './consent.js';
import type { ScopeItem } from './provider.js';

/**
 * 철회 즉시 파기 (FR-018, F-04): mydata_value 삭제 + 판정 스냅샷 민감 항목 파기. 동의·접근 이력은 보존.
 * items 미지정 → 전체 철회
 */
export async function revoke(userId: number, consentId: number, items?: ScopeItem[]) {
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
    // 판정 스냅샷의 민감 항목 파기 (M05 소유 테이블이지만 법적 파기 의무 — 파기 전용 예외, SD_04 §9)
    await exec('UPDATE match_result SET sensitive_snapshot=NULL WHERE user_id=? AND sensitive_snapshot IS NOT NULL', [userId], c);
    await logAccess(userId, consentId, '철회', items?.join(',') ?? '전체', c);
  });
}
