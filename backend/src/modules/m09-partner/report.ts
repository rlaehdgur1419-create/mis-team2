import { q } from '../../config/db.js';
import { audit } from '../m00-trace/service.js';

/** 성과 리포트 (FR-040, F-06): 요청 조직(partner_id) 소유분만. partnerId=null 은 운영자 전체 열람 */
export async function report(partnerId: number | null, actorId: number) {
  const rows = await q<any>(
    `SELECT c.campaign_id, c.channel, c.title, c.executed_at, r.request_id, r.request_type, r.target_condition, p.name AS partner_name,
      m.impression_cnt, m.response_cnt, m.participation_cnt, m.response_rate, m.participation_rate
     FROM campaign c JOIN partnership_request r ON r.request_id=c.request_id JOIN partner p ON p.partner_id=r.partner_id
     LEFT JOIN performance_metric m ON m.campaign_id=c.campaign_id ${partnerId != null ? 'WHERE r.partner_id=?' : ''} ORDER BY c.executed_at DESC`,
    partnerId != null ? [partnerId] : [],
  );
  await audit('성과리포트열람', actorId, 'partner', partnerId, undefined, false);
  const tot = rows.reduce(
    (a, r) => ({ imp: a.imp + (r.impression_cnt ?? 0), resp: a.resp + (r.response_cnt ?? 0), part: a.part + (r.participation_cnt ?? 0) }),
    { imp: 0, resp: 0, part: 0 },
  );
  return {
    campaigns: rows,
    totals: { ...tot, responseRate: tot.imp ? tot.resp / tot.imp : 0, participationRate: tot.imp ? tot.part / tot.imp : 0 },
  };
}
