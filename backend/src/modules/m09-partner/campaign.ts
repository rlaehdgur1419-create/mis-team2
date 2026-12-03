import { q, one, exec } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { HttpError, ageBand, regionOf } from '../../common/http.js';
import { audit } from '../m00-trace/service.js';
import { notify } from '../m07-calendar/notice.js';
import type { Target } from './aggregate.js';

/** 캠페인 실행 (FR-038·039): 지자체=B2G푸시, 금융사=B2B추천중개만. 수신 동의자에게만 발송 */
export async function run(requestId: number, partnerId: number | null, title: string, actorId: number) {
  const req = await one<any>(
    'SELECT r.*, p.partner_type, p.name FROM partnership_request r JOIN partner p ON p.partner_id=r.partner_id WHERE r.request_id=?',
    [requestId],
  );
  if (!req || (partnerId != null && req.partner_id !== partnerId)) throw new HttpError(404, '요청을 찾을 수 없어요', 'NOT_FOUND');
  const channel = req.partner_type === '지자체' ? 'B2G푸시' : 'B2B추천중개';
  const t: Target = JSON.parse(req.target_condition ?? '{}');
  const users = (
    await q<any>(`SELECT u.user_id, up.age, up.residence, up.employment_type FROM app_user u JOIN user_profile up ON up.user_id=u.user_id
     WHERE u.role='청년' AND u.promo_consent=TRUE AND u.is_active=TRUE`)
  ).filter(
    (u) =>
      (!t.region || regionOf(u.residence) === t.region) &&
      (!t.ageBand || ageBand(u.age) === t.ageBand) &&
      (!t.employmentType || u.employment_type === t.employmentType),
  );
  if (!users.length) throw new HttpError(422, '수신 동의한 대상자가 없어 발송할 수 없어요', 'NO_RECIPIENT');
  const c = await exec('INSERT INTO campaign (request_id, channel, title, executed_at) VALUES (?,?,?,?)', [
    requestId,
    channel,
    title,
    nowSql(),
  ]);
  for (const u of users)
    await notify(
      u.user_id,
      '시스템',
      `[${req.name}] ${title}`,
      channel === 'B2G푸시'
        ? '지자체 맞춤 정책 안내예요. 수신 거부는 설정에서 할 수 있어요.'
        : '제휴 금융상품 추천이에요(판매 아님). 수신 거부는 설정에서 할 수 있어요.',
    );
  // 성과 지표: 발송 수 = 노출, 반응·참여는 모의 추정(실서비스는 클릭·전환 이벤트로 집계)
  const imp = users.length;
  const resp = Math.round(imp * (0.2 + Math.random() * 0.3));
  const part = Math.round(resp * (0.2 + Math.random() * 0.4));
  await exec('INSERT INTO performance_metric (campaign_id, impression_cnt, response_cnt, participation_cnt) VALUES (?,?,?,?)', [
    c.insertId,
    imp,
    resp,
    part,
  ]);
  await audit('캠페인실행', actorId, 'campaign', c.insertId, `${channel} · ${imp}명`);
  return { campaignId: c.insertId, channel, recipients: imp };
}
