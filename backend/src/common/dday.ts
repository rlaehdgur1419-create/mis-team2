/** 조회 시점 기준 D-Day (FR-031). 음수면 마감 지남 */
export function dday(date: string | Date | null | undefined, now = new Date()): number | null {
  if (!date) return null;
  const d = new Date(typeof date === 'string' ? date.slice(0, 10) + 'T00:00:00+09:00' : date);
  const today = new Date(now.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }) + 'T00:00:00+09:00');
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}
export function ymd(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
}
export function addDays(base: Date | string, n: number): Date {
  const d = new Date(typeof base === 'string' ? base.slice(0, 10) + 'T00:00:00+09:00' : base);
  d.setDate(d.getDate() + n);
  return d;
}
export function nowSql(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
}
