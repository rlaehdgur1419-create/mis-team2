import { Router } from 'express';
import { wrap } from '../../common/http.js';
import { q, one } from '../../config/db.js';
import { dday } from '../../common/dday.js';
import { requirePerm } from '../../middleware/auth.js';

/**
 * 메인 대시보드.
 * - GET /dashboard/overview: 공개 지표만 (정책·분야·지역·마감 임박·사용 현황)
 * - GET /dashboard/ops: 게이트·검수 적체·수집 상태 — 운영자·전문가 전용 (FR-003, F-07)
 */
export const dashboardRoutes = Router();

dashboardRoutes.get(
  '/dashboard/overview',
  wrap(async (_req, res) => {
    const [k] = await q<any>(`SELECT
     (SELECT COUNT(*) FROM policy) AS policies,
     (SELECT COUNT(*) FROM policy WHERE current_deadline>=CURDATE()) AS open_policies,
     (SELECT COUNT(*) FROM data_source) AS sources,
     (SELECT COUNT(*) FROM eligibility_ruleset WHERE is_current=TRUE AND verification_status='검증됨') AS verified,
     (SELECT COUNT(*) FROM app_user WHERE role='청년') AS youth,
     (SELECT COUNT(*) FROM user_profile WHERE matchable_flag=TRUE) AS matchable_profiles,
     (SELECT COUNT(DISTINCT user_id) FROM mydata_consent WHERE consent_status='동의') AS mydata_users,
     (SELECT COUNT(*) FROM match_result WHERE is_latest=TRUE AND fit_result<>'부적합') AS matches,
     (SELECT COUNT(DISTINCT user_id) FROM match_result WHERE is_latest=TRUE AND fit_result='적합') AS matched_users,
     (SELECT COUNT(*) FROM policy_explanation WHERE gen_status='성공') AS explanations,
     (SELECT COUNT(*) FROM calendar_event WHERE reg_status<>'취소' AND event_type='신청마감') AS calendar_events,
     (SELECT COUNT(*) FROM notification_schedule WHERE noti_status='발송') AS notis_sent,
     (SELECT COUNT(*) FROM partner) AS partners,
     (SELECT COUNT(*) FROM campaign) AS campaigns,
     (SELECT COALESCE(SUM(participation_cnt),0) FROM performance_metric) AS participations`);
    const categories = await q<any>(
      'SELECT category, COUNT(*) AS cnt FROM policy WHERE current_deadline>=CURDATE() GROUP BY category ORDER BY cnt DESC',
    );
    const regions = await q<any>(
      "SELECT SUBSTRING_INDEX(region,' ',1) AS region, COUNT(*) AS cnt FROM policy WHERE current_deadline>=CURDATE() GROUP BY SUBSTRING_INDEX(region,' ',1) ORDER BY cnt DESC",
    );
    const deadlines = (
      await q<any>(`SELECT p.policy_id, p.title, p.agency, p.region, p.category, p.benefit_summary, p.current_deadline, rs.verification_status,
      (SELECT dh.prev_deadline_date FROM deadline_history dh WHERE dh.policy_id=p.policy_id AND dh.change_type<>'신규' ORDER BY dh.changed_at DESC LIMIT 1) AS prev_deadline
     FROM policy p JOIN eligibility_ruleset rs ON rs.policy_id=p.policy_id AND rs.is_current=TRUE
     WHERE rs.verification_status<>'보류' AND p.current_deadline>=CURDATE() ORDER BY p.current_deadline LIMIT 8`)
    ).map((r) => ({ ...r, dday: dday(r.current_deadline), prev_dday: dday(r.prev_deadline) }));
    res.json({ kpi: k, categories, regions, deadlines });
  }),
);

dashboardRoutes.get(
  '/dashboard/ops',
  requirePerm('collection:monitor', 'review:work'),
  wrap(async (_req, res) => {
    const [kpi] = await q<any>(`SELECT
     (SELECT COUNT(*) FROM eligibility_ruleset WHERE is_current=TRUE AND verification_status='검증필요') AS needs_review,
     (SELECT COUNT(*) FROM eligibility_ruleset WHERE is_current=TRUE AND verification_status='보류') AS on_hold,
     (SELECT COUNT(*) FROM review_task WHERE task_status<>'완료') AS review_pending,
     (SELECT COUNT(*) FROM review_verdict) AS verdicts,
     (SELECT COUNT(*) FROM correction_rule) AS corrections`);
    const gates = await q<any>('SELECT gate_code, COUNT(*) AS open_cnt FROM v_open_gate GROUP BY gate_code');
    const gateTotals = await q<any>(
      'SELECT gate_code, COUNT(*) AS total, SUM(released_at IS NOT NULL) AS released FROM gate_event GROUP BY gate_code',
    );
    const collection =
      await q<any>(`SELECT DATE(started_at) AS day, SUM(new_cnt) AS new_cnt, SUM(changed_cnt) AS changed_cnt, SUM(run_status='연기') AS failed
     FROM collection_run WHERE started_at >= CURDATE() - INTERVAL 13 DAY GROUP BY DATE(started_at) ORDER BY day`);
    const lastRun = await one<any>(
      'SELECT r.started_at, r.run_status, s.name FROM collection_run r LEFT JOIN data_source s ON s.source_id=r.source_id ORDER BY r.run_id DESC LIMIT 1',
    );
    res.json({ kpi, gates, gateTotals, collection, lastRun });
  }),
);
