import { q } from '../../config/db.js';
import { on } from '../../common/events.js';
import { screen } from './service.js';
import { notify } from '../m07-calendar/notice.js';

/** 재스크리닝 구독 (FR-022): 대상 사용자 재판정 후 변경분을 통지 */
export function registerRescreen() {
  on('rescreen.requested', async ({ policyIds, userIds, reason }) => {
    let users = userIds ?? [];
    if (!users.length && policyIds?.length) {
      users = (
        await q<any>(
          `SELECT DISTINCT user_id FROM match_result WHERE is_latest=TRUE AND policy_id IN (${policyIds.map(() => '?').join(',')})`,
          policyIds,
        )
      ).map((r) => r.user_id);
    }
    for (const uid of users) {
      const before = await q<any>('SELECT v.policy_id, v.fit_result, v.badge FROM v_match_with_verification v WHERE v.user_id=?', [uid]);
      const prof = await q<any>('SELECT matchable_flag FROM user_profile WHERE user_id=?', [uid]);
      if (!prof[0]?.matchable_flag) continue;
      const after = await screen(uid);
      if (!before.length) continue; // 첫 판정은 통지하지 않음
      const bmap = new Map(before.map((b) => [b.policy_id, b]));
      const changed = after.matched.filter((m) => {
        const b = bmap.get(m.policyId);
        return !b || b.fit_result !== m.fit || b.badge !== m.badge;
      });
      const resolved = changed.filter((m) => m.badge === '검증됨' && bmap.get(m.policyId)?.badge === '검증 필요');
      if (changed.length && reason !== '프로필 변경') {
        await notify(
          uid,
          resolved.length ? '검증완료' : '재스크리닝',
          resolved.length ? `'${resolved[0].title}' 검증이 끝났어요` : `혜택 결과가 ${changed.length}건 바뀌었어요`,
          `${reason}로 결과를 다시 확인했어요. ${changed
            .slice(0, 3)
            .map((c) => c.title)
            .join(', ')}`,
        );
      }
    }
  });
}
