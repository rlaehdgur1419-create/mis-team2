import cron from 'node-cron';
import { expireDue } from '../modules/m04-mydata/revoke.js';

/** 동의 만료 파기 잡 (T106): 매일 03:00 Asia/Seoul, 유효기간이 지난 동의의 민감값을 파기 */
export function startConsentExpiryJob() {
  cron.schedule(
    '0 3 * * *',
    async () => {
      try {
        const r = await expireDue();
        if (r.expired) console.log('[consent-expiry]', JSON.stringify(r));
      } catch (e) {
        console.error('[consent-expiry] failed', e);
      }
    },
    { timezone: 'Asia/Seoul' },
  );
}
