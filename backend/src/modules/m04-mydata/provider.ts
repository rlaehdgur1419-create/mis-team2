/** 마이데이터 사업자 모의 어댑터 (T075). 실제 연동 시 동일 인터페이스로 교체 */
export type ScopeItem = '소득분위' | '건보료' | '주거형태';
export const SCOPE_ITEMS: ScopeItem[] = ['소득분위', '건보료', '주거형태'];

export interface MydataProvider {
  fetch(userId: number, items: ScopeItem[]): Promise<Partial<Record<ScopeItem, string>>>;
}

function seeded(n: number) {
  const x = Math.sin(n * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

export const mockProvider: MydataProvider = {
  async fetch(userId, items) {
    await new Promise((r) => setTimeout(r, 150));
    const out: Partial<Record<ScopeItem, string>> = {};
    const decile = 1 + Math.floor(seeded(userId) * 8);
    for (const it of items) {
      if (it === '소득분위') out[it] = String(decile);
      if (it === '건보료') out[it] = String(20000 + decile * 9000 + Math.floor(seeded(userId + 7) * 5000));
      if (it === '주거형태') out[it] = ['월세', '전세', '자가', '기타'][Math.floor(seeded(userId + 3) * 4)];
    }
    return out;
  },
};

export function band(item: ScopeItem, v: string): string {
  if (item === '소득분위') {
    const n = Number(v);
    const lo = n % 2 ? n : n - 1;
    return `${lo}–${lo + 1}분위`;
  }
  if (item === '건보료') return `월 ${'●'.repeat(Math.max(1, v.length - 3))},●●●원`;
  return v; // 주거형태: 범주값
}
