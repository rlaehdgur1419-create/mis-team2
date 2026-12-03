import { addDays, ymd } from '../../common/dday.js';
import { cfg } from '../../common/settings.js';

/** 마감·서류 마일스톤 산출 (FR-027) */
export function milestones(deadline: string, today = new Date()) {
  const prep = addDays(deadline, -cfg().DOC_PREP_DAYS_BEFORE);
  const t = ymd(today);
  return [
    { type: '서류준비' as const, date: ymd(prep) < t ? t : ymd(prep) },
    { type: '신청마감' as const, date: deadline.slice(0, 10) },
  ];
}
/** 단계별 알림 시각 (마감 n일 전 09:00 KST), 이미 지난 단계는 제외 */
export function notificationTimes(deadline: string, now = new Date()) {
  return cfg()
    .NOTIFY_STAGES.map((n) => ({ stage: n === 0 ? 'D-Day' : `D-${n}`, at: `${ymd(addDays(deadline, -n))} 09:00:00` }))
    .filter((x) => new Date(x.at.replace(' ', 'T') + '+09:00') > now);
}
