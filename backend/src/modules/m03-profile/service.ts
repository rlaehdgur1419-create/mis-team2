import { z } from 'zod';
import { one, exec } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { recordGate, clearGate, audit } from '../m00-trace/service.js';

export const EMPLOYMENT = ['재직', '구직', '학생', '기타'] as const;
export const REQUIRED = [
  { key: 'age', label: '연령' },
  { key: 'residence', label: '거주지' },
  { key: 'householdSize', label: '가구원 수' },
  { key: 'employmentType', label: '고용형태' },
] as const;

export const profileSchema = z.object({
  birthYm: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .nullish(),
  age: z.coerce.number().int().min(15, '만 15세 이상이어야 해요').max(99).nullish(),
  residence: z.string().trim().min(2).max(100).nullish(),
  householdSize: z.coerce.number().int().min(1, '가구원 수는 1명 이상이에요').max(20).nullish(),
  employmentType: z.enum(EMPLOYMENT).nullish(),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export function ageFromBirthYm(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  const now = new Date();
  let a = now.getFullYear() - y;
  if (now.getMonth() + 1 < m) a--;
  return a;
}

function toRow(p: any) {
  return (
    p && {
      profileId: p.profile_id,
      userId: p.user_id,
      birthYm: p.birth_ym,
      age: p.age,
      residence: p.residence,
      householdSize: p.household_size,
      employmentType: p.employment_type,
      matchable: !!p.matchable_flag,
      updatedAt: p.updated_at,
    }
  );
}

export async function getProfile(userId: number) {
  return toRow(await one('SELECT * FROM user_profile WHERE user_id=?', [userId]));
}

/**
 * 저장(전체·부분). 필수 4항목이 하나라도 비면 G2 기록 후 저장 차단 (FR-014, UC3 A1).
 * G2 subject_id = user_id (프로필이 아직 없을 수 있음).
 */
export async function saveProfile(userId: number, input: ProfileInput, partial: boolean) {
  const cur = (await getProfile(userId)) ?? {};
  const merged: any = partial ? { ...cur, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) } : { ...input };
  if (merged.birthYm && merged.age == null) merged.age = ageFromBirthYm(merged.birthYm);
  const missing = REQUIRED.filter((f) => merged[f.key] == null || merged[f.key] === '');
  if (missing.length) {
    const reason = `${missing.map((m) => m.label).join('·')} 미입력 (BR-USR-01)`;
    const gateId = await recordGate('G2', 'profile', userId, reason);
    return {
      ok: false as const,
      gate: { gateEventId: gateId, code: 'G2', reason, missing: missing.map((m) => m.key), releaser: '본인 재입력' },
    };
  }
  const now = nowSql();
  await exec(
    `INSERT INTO user_profile (user_id, birth_ym, age, residence, household_size, employment_type, updated_at) VALUES (?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE birth_ym=VALUES(birth_ym), age=VALUES(age), residence=VALUES(residence), household_size=VALUES(household_size), employment_type=VALUES(employment_type), updated_at=VALUES(updated_at)`,
    [userId, merged.birthYm ?? null, merged.age, merged.residence, merged.householdSize, merged.employmentType, now],
  );
  await clearGate('G2', 'profile', userId, '본인 재입력');
  await audit('프로필저장', userId, 'profile', userId);
  return { ok: true as const, profile: await getProfile(userId) };
}

/**
 * 계정 역할·활성·소속 변경. app_user 쓰기 소유는 M03 (SD_04 §3).
 * 권한 검사(SELF·PARTNER_REQUIRED)는 호출하는 관리 라우트가 한다.
 */
export async function updateAccount(userId: number, a: { role: string; isActive: boolean; partnerId: number | null }) {
  await exec('UPDATE app_user SET role=?, is_active=?, partner_id=? WHERE user_id=?', [
    a.role,
    a.isActive,
    a.role === '제휴사' ? a.partnerId : null,
    userId,
  ]);
}
