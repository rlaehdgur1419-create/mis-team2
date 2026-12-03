/** fetch 래퍼 (T022): 토큰 부착·공통 오류 처리. 백엔드는 항상 같은 출처의 /api (9512 → 9532 프록시) */
import { markDegraded, markHealthy } from '@/stores/status';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code: string,
    public data: any,
  ) {
    super(message);
  }
}
const KEY = 'ypm.token';
export const tokenStore = {
  get: () => localStorage.getItem(KEY),
  set: (t: string | null) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY)),
};
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: any; query?: Record<string, any> } = {}): Promise<T> {
  const qs = opts.query
    ? '?' +
      new URLSearchParams(
        Object.entries(opts.query)
          .filter(([, v]) => v != null && v !== '')
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : '';
  const headers: Record<string, string> = {};
  const t = tokenStore.get();
  if (t) headers.authorization = `Bearer ${t}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`/api${path}${qs}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    markDegraded();
    throw new ApiError(0, '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.', 'NETWORK', null);
  }
  const data = await res.json().catch(() => null);
  // 전역 장애 배너 (T109): 5xx(프록시 502·504 포함)는 장애, 그 밖의 응답은 서버가 살아 있다는 뜻
  if (res.status >= 500) markDegraded();
  else markHealthy();
  if (!res.ok) {
    if (res.status === 401 && t) onUnauthorized?.();
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.message ?? '요청을 처리하지 못했어요', e.code ?? 'ERROR', e);
  }
  return data as T;
}
export const get = <T = any>(p: string, query?: Record<string, any>) => api<T>(p, { query });
export const post = <T = any>(p: string, body?: any) => api<T>(p, { method: 'POST', body: body ?? {} });
export const patch = <T = any>(p: string, body?: any) => api<T>(p, { method: 'PATCH', body });
export const put = <T = any>(p: string, body?: any) => api<T>(p, { method: 'PUT', body });
export const del = <T = any>(p: string, query?: Record<string, any>) => api<T>(p, { method: 'DELETE', query });
