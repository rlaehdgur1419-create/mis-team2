/** 외부 캘린더 어댑터 (FR-028). Google은 모의 구현, Apple은 인터페이스만 */
export interface CalendarAdapter {
  provider: 'Google' | 'Apple';
  register(title: string, date: string): Promise<string>;
}

export const googleAdapter: CalendarAdapter = {
  provider: 'Google',
  async register(_title, _date) {
    await new Promise((r) => setTimeout(r, 100));
    if (Math.random() < 0.25) throw new Error('Google Calendar API 403 — 토큰 만료');
    return `gcal_${Date.now().toString(36)}`;
  },
};
export const appleAdapter: CalendarAdapter = {
  provider: 'Apple',
  async register() {
    throw new Error('Apple 캘린더 연동은 아직 지원하지 않아요');
  },
};

export async function registerExternal(provider: 'Google' | 'Apple', title: string, date: string, retries = 1) {
  const ad = provider === 'Google' ? googleAdapter : appleAdapter;
  let err = '';
  for (let i = 0; i <= retries; i++) {
    try {
      return { ok: true as const, ref: await ad.register(title, date) };
    } catch (e: any) {
      err = e.message;
    }
  }
  return { ok: false as const, error: err };
}
