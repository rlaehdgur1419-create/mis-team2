/**
 * 기준 중위소득으로 소득분위를 계산한다 (R2-11·R2-12).
 * - 금액: 보건복지부 고시 2026년 기준 중위소득 (월, 원). 매년 갱신. 화면용 표 frontend/src/data/medianIncome.ts 와 값을 맞출 것
 * - 분위 상한(중위소득 대비 %): 한국장학재단 학자금 지원구간 방식
 */
export const MEDIAN_YEAR = 2026;
export const MEDIAN_INCOME: Record<number, number> = {
  1: 2_564_238,
  2: 4_199_292,
  3: 5_359_036,
  4: 6_494_738,
  5: 7_556_719,
  6: 8_555_952,
};
/** 1~9분위 상한(%). 이를 넘으면 10분위 */
const UPPER_PCT = [30, 50, 70, 90, 100, 130, 150, 200, 300];

export const clampHousehold = (h?: number | null) => Math.min(6, Math.max(1, Math.round(h ?? 1)));

/** 가구 연소득(원)과 가구원 수로 소득분위(1~10)를 구한다 */
export function decileOfAnnual(annualIncome: number, householdSize?: number | null): number {
  const monthly = annualIncome / 12;
  const pct = (monthly / MEDIAN_INCOME[clampHousehold(householdSize)]) * 100;
  const i = UPPER_PCT.findIndex((u) => pct <= u);
  return i === -1 ? 10 : i + 1;
}
