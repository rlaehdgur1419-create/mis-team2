import cron from 'node-cron';
import { dispatchDue } from '../modules/m07-calendar/service.js';

/** 알림 발송 워커: 10분마다 도래한 알림 발송 */
export function startNotifyJob() {
  cron.schedule(
    '*/10 * * * *',
    async () => {
      try {
        const r = await dispatchDue();
        if (r.sent) console.log('[notify] sent', r.sent);
      } catch (e) {
        console.error('[notify] failed', e);
      }
    },
    { timezone: 'Asia/Seoul' },
  );
}
