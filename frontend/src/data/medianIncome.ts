/**
 * 기준 중위소득과 소득분위 구간표 (R2-11).
 * - 금액: 보건복지부 고시 2026년 기준 중위소득 (월, 원). 해마다 7~8월에 다음 해 금액이 고시되므로 매년 갱신한다.
 * - 분위 ↔ 중위소득 비율: 한국장학재단 학자금 지원구간(1~10구간)과 같은 방식.
 *   이 서비스의 '소득분위'는 이 표를 기준으로 읽는다.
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
/** 다음 해 고시 금액 (확인된 가구만) — 안내 문구용 */
export const NEXT_YEAR = { year: 2027, one: 2_736_042, four: 6_929_885 };
export const SOURCE = '보건복지부 2026년 기준 중위소득 고시 · 한국장학재단 학자금 지원구간 방식';

export interface Decile {
  n: number;
  /** 기준 중위소득 대비 상한(%). 10분위는 하한 */
  pct: number;
  desc: string;
}
export const DECILES: Decile[] = [
  { n: 1, pct: 30, desc: '생계급여 선정기준(32%)에 가까운 소득' },
  { n: 2, pct: 50, desc: '의료(40%)·주거(48%)·교육급여(50%) 기준 수준' },
  { n: 3, pct: 70, desc: '중위소득 60% 기준 정책이 이 구간에 걸쳐요' },
  { n: 4, pct: 90, desc: '중위소득의 10분의 9 이하' },
  { n: 5, pct: 100, desc: '중위소득 100% — 딱 가운데 소득' },
  { n: 6, pct: 130, desc: '중위소득 120% 기준 정책이 이 구간에 걸쳐요' },
  { n: 7, pct: 150, desc: '중위소득 150% — 청년 정책에서 자주 쓰는 기준' },
  { n: 8, pct: 200, desc: '중위소득 180% 기준 정책이 이 구간에 걸쳐요' },
  { n: 9, pct: 300, desc: '중위소득의 3배 이하' },
  { n: 10, pct: 300, desc: '중위소득의 3배 초과' },
];
/** 정책 조건에 자주 나오는 비율 */
export const COMMON_PCTS = [60, 100, 150];

export const clampHousehold = (h?: number | null) => Math.min(6, Math.max(1, Math.round(h ?? 1)));
export const amountOf = (pct: number, household: number) => Math.floor((MEDIAN_INCOME[clampHousehold(household)] * pct) / 100);
/** 비율이 속하는 분위 (상한이 비율 이상인 첫 분위) */
export const decileOfPct = (pct: number) => DECILES.find((d) => d.n < 10 && d.pct >= pct)?.n ?? 10;
export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
/** '3–4분위', '3분위' 같은 표기에서 분위 범위를 읽는다 */
export function parseBand(s?: string | null): [number, number] | null {
  const m = s?.match(/(\d+)\s*[–-]\s*(\d+)\s*분위/) ?? s?.match(/(\d+)\s*분위/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2] ?? m[1])];
}

/** 가구 연소득(원)과 가구원 수로 소득분위(1~10). 백엔드 common/medianIncome.ts 와 같은 계산 (R2-12) */
export function decileOfAnnual(annualIncome: number, household?: number | null): number {
  const pct = (annualIncome / 12 / MEDIAN_INCOME[clampHousehold(household)]) * 100;
  return DECILES.find((d) => d.n < 10 && pct <= d.pct)?.n ?? 10;
}
/** 화면 표기: 정확한 분위 대신 두 분위 묶음 (FR-017, 백엔드 band() 와 같음) */
export function bandOf(n: number) {
  const lo = n % 2 ? n : n - 1;
  return `${lo}–${lo + 1}분위`;
}
