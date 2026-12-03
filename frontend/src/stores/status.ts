import { reactive } from 'vue';

/**
 * 서비스 연결 상태 (T109, SD_02 §13 전역 실패 규칙).
 * API가 네트워크 오류·5xx를 내면 degraded 로 바꾸고, 성공 응답이 오면 해제한다.
 * 화면은 언마운트하지 않으므로 입력값과 진행 위치가 그대로 남는다. 토스트로 대신하지 않는다(U1).
 */
export const status = reactive<{ degraded: boolean; since: Date | null }>({ degraded: false, since: null });

const RECHECK_MS = 30_000;
let timer: ReturnType<typeof setInterval> | null = null;

async function recheck() {
  try {
    const r = await fetch('/api/health');
    if (r.ok) markHealthy();
  } catch {
    /* 아직 장애 — 다음 주기에 다시 확인 */
  }
}

export function markDegraded() {
  if (status.degraded) return;
  status.degraded = true;
  status.since = new Date();
  timer = setInterval(recheck, RECHECK_MS);
}

export function markHealthy() {
  if (!status.degraded) return;
  status.degraded = false;
  status.since = null;
  if (timer) clearInterval(timer);
  timer = null;
}
