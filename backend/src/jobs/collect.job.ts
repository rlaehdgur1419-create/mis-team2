import cron from 'node-cron';
import { env } from '../config/env.js';
import { runCollection } from '../modules/m01-collect/service.js';
import { reevaluate } from '../modules/m09-partner/aggregate.js';

/** 수집 스케줄러 (FR-013): 주기는 설정값(COLLECT_CRON), 수동 실행 API 없음 */
export function startCollectJob() {
  cron.schedule(
    env.COLLECT_CRON,
    async () => {
      try {
        const r = await runCollection('스케줄러');
        console.log('[collect]', JSON.stringify(r));
        await reevaluate();
      } catch (e) {
        console.error('[collect] failed', e);
      }
    },
    { timezone: 'Asia/Seoul' },
  );
}
