import { env } from './config/env.js';
import { createApp } from './app.js';
import { registerCollectSubscribers } from './modules/m01-collect/service.js';
import { registerExtractSubscribers } from './modules/m02-extract/service.js';
import { registerRescreen } from './modules/m05-screening/rescreen.js';
import { registerCalendarSubscribers } from './modules/m07-calendar/service.js';
import { registerReviewQueue } from './modules/m08-review/queue.js';
import { startCollectJob } from './jobs/collect.job.js';
import { startNotifyJob } from './jobs/notify.job.js';
import { startConsentExpiryJob } from './jobs/consent-expiry.job.js';
import { startSettings } from './common/settings.js';

await startSettings(); // 운영 설정 로드 (T110) — 실패해도 기본값으로 기동
registerCollectSubscribers();
registerExtractSubscribers();
registerRescreen();
registerCalendarSubscribers();
registerReviewQueue();
startCollectJob();
startNotifyJob();
startConsentExpiryJob();

createApp().listen(env.PORT, '0.0.0.0', () => console.log(`[ypm-backend] listening on :${env.PORT}`));
