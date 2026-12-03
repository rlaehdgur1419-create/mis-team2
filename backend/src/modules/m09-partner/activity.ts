import { exec, one } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { ageBand, regionOf } from '../../common/http.js';

/** 비식별 활동 기록 (F-10): user_id를 저장하지 않고 범주값만 남긴다 */
export async function recordActivity(
  userId: number,
  policyId: number | null,
  action: '조회' | '해설' | '일정등록' | '캠페인반응' | '캠페인참여',
) {
  const p = await one<any>('SELECT age, residence, employment_type FROM user_profile WHERE user_id=?', [userId]);
  if (!p) return;
  await exec('INSERT INTO user_activity (region, age_band, employment_type, policy_id, action, occurred_at) VALUES (?,?,?,?,?,?)', [
    regionOf(p.residence),
    ageBand(p.age),
    p.employment_type ?? '미상',
    policyId,
    action,
    nowSql(),
  ]);
}
