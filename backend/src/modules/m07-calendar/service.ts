import type { PoolConnection } from 'mysql2/promise';
import { q, one, exec, tx } from '../../config/db.js';
import { nowSql, dday } from '../../common/dday.js';
import { HttpError } from '../../common/http.js';
import { on } from '../../common/events.js';
import { audit } from '../m00-trace/service.js';
import { recordActivity } from '../m09-partner/activity.js';
import { milestones, notificationTimes } from './schedule.js';
import { registerExternal } from './google.js';
import { notify } from './notice.js';

async function scheduleNotis(c: PoolConnection, eventId: number, deadline: string, changed = false) {
  for (const n of notificationTimes(deadline))
    await exec(
      'INSERT INTO notification_schedule (event_id, stage, scheduled_at, change_flag) VALUES (?,?,?,?)',
      [eventId, n.stage, n.at, changed],
      c,
    );
}

/** 일정 등록 (FR-027~029). 외부 연동 실패 시 재시도 후 인앱 대체 */
export async function addEvent(userId: number, matchId: number, provider: 'Google' | 'Apple' | null) {
  const m = await one<any>(
    'SELECT mr.match_id, mr.policy_id, p.title, p.current_deadline FROM match_result mr JOIN policy p ON p.policy_id=mr.policy_id WHERE mr.match_id=? AND mr.user_id=?',
    [matchId, userId],
  );
  if (!m) throw new HttpError(404, '매칭 결과를 찾을 수 없어요', 'NOT_FOUND');
  if (!m.current_deadline) throw new HttpError(422, '마감일이 정해지지 않은 정책이에요', 'NO_DEADLINE');
  if (dday(m.current_deadline)! < 0) throw new HttpError(422, '이미 마감된 정책이에요', 'CLOSED');
  if (await one("SELECT 1 FROM calendar_event WHERE user_id=? AND policy_id=? AND reg_status<>'취소'", [userId, m.policy_id]))
    throw new HttpError(409, '이미 캘린더에 담긴 정책이에요', 'DUPLICATE');
  let regStatus: '등록' | '인앱대체' = '등록',
    fallback: string | null = null;
  if (provider) {
    const r = await registerExternal(provider, m.title, m.current_deadline);
    if (!r.ok) {
      regStatus = '인앱대체';
      fallback = r.error;
    }
  }
  const ids = await tx(async (c) => {
    const out: number[] = [];
    for (const ms of milestones(m.current_deadline)) {
      const e = await exec(
        'INSERT INTO calendar_event (user_id, match_id, policy_id, event_type, event_date, reg_target, external_provider, reg_status) VALUES (?,?,?,?,?,?,?,?)',
        [userId, matchId, m.policy_id, ms.type, ms.date, provider && regStatus === '등록' ? '외부' : '인앱', provider, regStatus],
        c,
      );
      out.push(e.insertId);
      if (ms.type === '신청마감') await scheduleNotis(c, e.insertId, m.current_deadline);
    }
    return out;
  });
  await audit('일정등록', userId, 'policy', m.policy_id, regStatus);
  await recordActivity(userId, m.policy_id, '일정등록');
  return { eventIds: ids, regStatus, fallbackReason: fallback };
}

export async function listEvents(userId: number) {
  const rows = await q<any>(
    `SELECT v.*, p.title, p.agency, p.category,
      (SELECT COUNT(*) FROM notification_schedule n WHERE n.event_id=v.event_id AND n.noti_status='설정됨') AS pending_noti,
      (SELECT MIN(n.scheduled_at) FROM notification_schedule n WHERE n.event_id=v.event_id AND n.noti_status='설정됨') AS next_noti
    FROM v_calendar_dday v JOIN policy p ON p.policy_id=v.policy_id WHERE v.user_id=? ORDER BY v.event_date`,
    [userId],
  );
  return rows;
}

export async function cancel(userId: number, eventId: number) {
  const e = await one<any>("SELECT policy_id FROM calendar_event WHERE event_id=? AND user_id=? AND reg_status<>'취소'", [eventId, userId]);
  if (!e) throw new HttpError(404, '일정을 찾을 수 없어요', 'NOT_FOUND');
  await tx(async (c) => {
    const evs = await q<any>('SELECT event_id FROM calendar_event WHERE user_id=? AND policy_id=?', [userId, e.policy_id], c);
    await exec("UPDATE calendar_event SET reg_status='취소' WHERE user_id=? AND policy_id=?", [userId, e.policy_id], c);
    await exec(
      `UPDATE notification_schedule SET noti_status='취소' WHERE noti_status='설정됨' AND event_id IN (${evs.map(() => '?').join(',')})`,
      evs.map((x) => x.event_id),
      c,
    );
  });
  await audit('일정취소', userId, 'policy', e.policy_id);
}

/** 외부 캘린더 재연동 */
export async function reconnect(userId: number, eventId: number) {
  const e = await one<any>(
    'SELECT ce.*, p.title FROM calendar_event ce JOIN policy p ON p.policy_id=ce.policy_id WHERE ce.event_id=? AND ce.user_id=?',
    [eventId, userId],
  );
  if (!e) throw new HttpError(404, '일정을 찾을 수 없어요', 'NOT_FOUND');
  const r = await registerExternal(e.external_provider ?? 'Google', e.title, e.event_date);
  if (r.ok)
    await exec(
      "UPDATE calendar_event SET reg_status='등록', reg_target='외부', external_provider=COALESCE(external_provider,'Google') WHERE user_id=? AND policy_id=? AND reg_status<>'취소'",
      [userId, e.policy_id],
    );
  return { ok: r.ok, error: r.ok ? null : r.error };
}

/** 알림 발송 워커 (푸시 모의: user_notice 로 전달) */
export async function dispatchDue() {
  const due = await q<any>(
    `SELECT n.noti_id, n.stage, n.change_flag, ce.user_id, ce.event_date, p.title FROM notification_schedule n
     JOIN calendar_event ce ON ce.event_id=n.event_id JOIN policy p ON p.policy_id=ce.policy_id
     WHERE n.noti_status='설정됨' AND n.scheduled_at<=? AND ce.reg_status<>'취소' LIMIT 500`,
    [nowSql()],
  );
  for (const d of due) {
    await notify(
      d.user_id,
      '알림',
      `${d.title} 마감 ${d.stage}`,
      `${d.event_date}까지 신청해 주세요.${d.change_flag ? ' (변경된 마감일 기준)' : ''}`,
    );
    await exec("UPDATE notification_schedule SET noti_status='발송', sent_at=? WHERE noti_id=?", [nowSql(), d.noti_id]);
  }
  return { sent: due.length };
}

/** 마감 변동 구독 (FR-030, BR-CAL-02 트리거 이관): 등록자 전원 일정·알림 갱신 + 전후 비교 통지 */
export function registerCalendarSubscribers() {
  // 동의 만료 → 재동의 안내 (T106). user_notice 쓰기 소유는 M07
  on('consent.expired', async ({ userId }) => {
    await notify(
      userId,
      '시스템',
      '마이데이터 동의 기간이 끝났어요',
      '동의 기간이 끝나 연동한 소득·건보료·주거 정보를 지웠어요. 지금 결과는 입력한 프로필만으로 판정한 거예요. 원하면 마이데이터 화면에서 다시 연동할 수 있어요.',
    );
  });
  on('deadline.changed', async ({ policyId, prev, next, changeType }) => {
    const evs = await q<any>(
      "SELECT ce.*, p.title FROM calendar_event ce JOIN policy p ON p.policy_id=ce.policy_id WHERE ce.policy_id=? AND ce.reg_status<>'취소' AND ce.event_type='신청마감'",
      [policyId],
    );
    for (const e of evs) {
      await tx(async (c) => {
        await exec(
          "UPDATE notification_schedule SET noti_status='취소' WHERE event_id IN (SELECT event_id FROM calendar_event WHERE user_id=? AND policy_id=?) AND noti_status='설정됨'",
          [e.user_id, policyId],
          c,
        );
        for (const ms of milestones(next)) {
          await exec(
            "UPDATE calendar_event SET prev_event_date=event_date, event_date=? WHERE user_id=? AND policy_id=? AND event_type=? AND reg_status<>'취소'",
            [ms.date, e.user_id, policyId, ms.type],
            c,
          );
        }
        await scheduleNotis(c, e.event_id, next, true);
      });
      const before = dday(prev),
        after = dday(next);
      await notify(
        e.user_id,
        '마감변동',
        changeType === '조기마감' || changeType === '예산소진' ? '마감이 앞당겨졌어요' : '마감일이 바뀌었어요',
        `${e.title} 마감이 D-${before} → D-${after}로 바뀌었어요. (${prev ?? '-'} → ${next}, ${changeType})`,
      );
    }
  });
}
