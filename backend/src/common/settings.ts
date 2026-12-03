/**
 * 운영 설정 (T110, plan D-08·P-04, spec '운영 설정값 — 재배포 없이 바꿀 수 있는 설정').
 * - 기본값: constants.ts 의 C ([제안값], 설계 미확정 — SD_01 §11-3)
 * - 덮어쓰기: app_setting 테이블 (관리자 화면에서 변경, 감사 기록)
 * - 동기 사용처(일정 계산 등)를 위해 메모리 캐시 cfg() 로 읽는다. 시작 시 로드, 60초마다·변경 즉시 갱신.
 */
import { z } from 'zod';
import { q } from '../config/db.js';
import { C } from './constants.js';

const int = (min: number, max: number) => z.number().int().min(min).max(max);
export const SETTING_DEFS = {
  EXTRACT_CONFIDENCE_MIN: {
    label: '추출 신뢰도 임계 (검증됨/검증필요 구분)',
    owner: '운영 + 행정 전문가',
    schema: z.number().min(0).max(1),
  },
  SAMPLE_RATE: { label: '정기 표본율 (검수)', owner: '행정 전문가', schema: z.number().min(0).max(1) },
  ANON_THRESHOLD: { label: '비식별 임계 표본 수 (G5)', owner: '법무 + 개인정보보호 담당', schema: int(1, 1000) },
  CONSENT_VALID_DAYS: { label: '마이데이터 동의 유효기간(일)', owner: '법무', schema: int(1, 3650) },
  NOTIFY_STAGES: {
    label: '알림 단계 (마감 n일 전)',
    owner: '기획',
    schema: z
      .array(int(0, 60))
      .min(1)
      .max(6)
      .refine((a) => new Set(a).size === a.length, '중복된 단계가 있어요'),
  },
  DOC_PREP_DAYS_BEFORE: { label: '서류 준비 일정 (마감 n일 전)', owner: '기획', schema: int(0, 60) },
  COLLECT_RETRY: { label: '수집 재시도 횟수', owner: '운영', schema: int(0, 10) },
  AUDIT_RETENTION_DAYS: { label: '감사 기록 보존기간(일)', owner: '법무', schema: int(30, 3650) },
  PRIORITY_REGIONS: { label: '우선 수집 지역', owner: '운영', schema: z.array(z.string().trim().min(1).max(20)).min(1).max(10) },
} as const;

export type SettingKey = keyof typeof SETTING_DEFS;
type Cfg = { -readonly [K in SettingKey]: K extends 'NOTIFY_STAGES' ? number[] : K extends 'PRIORITY_REGIONS' ? string[] : number };

const defaults = (): Cfg => ({
  EXTRACT_CONFIDENCE_MIN: C.EXTRACT_CONFIDENCE_MIN,
  SAMPLE_RATE: C.SAMPLE_RATE,
  ANON_THRESHOLD: C.ANON_THRESHOLD,
  CONSENT_VALID_DAYS: C.CONSENT_VALID_DAYS,
  NOTIFY_STAGES: [...C.NOTIFY_STAGES],
  DOC_PREP_DAYS_BEFORE: C.DOC_PREP_DAYS_BEFORE,
  COLLECT_RETRY: C.COLLECT_RETRY,
  AUDIT_RETENTION_DAYS: C.AUDIT_RETENTION_DAYS,
  PRIORITY_REGIONS: [...C.PRIORITY_REGIONS],
});

let current: Cfg = defaults();
let rows: { setting_key: string; setting_value: string; updated_at: string; updated_by: number | null }[] = [];

/** 현재 설정 (동기). 로드 전이나 DB 오류 시에는 기본값 */
export const cfg = (): Readonly<Cfg> => current;
export const defaultsOf = defaults;
export const overrides = () => rows;

export async function refreshSettings() {
  try {
    rows = await q<any>('SELECT setting_key, setting_value, updated_at, updated_by FROM app_setting');
  } catch (e) {
    console.error('[settings] load failed — 기본값 유지', e);
    return;
  }
  const next = defaults() as any;
  for (const r of rows) {
    const def = (SETTING_DEFS as any)[r.setting_key];
    if (!def) continue;
    const parsed = def.schema.safeParse(JSON.parse(r.setting_value));
    if (parsed.success) next[r.setting_key] = parsed.data;
    else console.error(`[settings] ${r.setting_key} 값이 잘못돼 기본값 사용`);
  }
  current = next;
}

let timer: ReturnType<typeof setInterval> | null = null;
export async function startSettings() {
  await refreshSettings();
  if (!timer) timer = setInterval(refreshSettings, 60_000);
}
