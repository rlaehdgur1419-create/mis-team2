import { reactive } from 'vue';
/** 토스트는 비차단 성공 통지 전용, 4초 (SD_05 피드백 계층). 게이트·오류 알림에 쓰지 않는다 */
export const toasts = reactive<{ id: number; text: string }[]>([]);
let n = 0;
export function toast(text: string) {
  const id = ++n;
  toasts.push({ id, text });
  setTimeout(() => {
    const i = toasts.findIndex((t) => t.id === id);
    if (i >= 0) toasts.splice(i, 1);
  }, 4000);
}
