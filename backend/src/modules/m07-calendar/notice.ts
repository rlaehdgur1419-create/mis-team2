import { exec, q } from '../../config/db.js';

/** 일정과 독립된 사용자 통지 (F-13) */
export async function notify(
  userId: number,
  type: '재스크리닝' | '마감변동' | '알림' | '검증완료' | '시스템',
  title: string,
  body?: string,
) {
  await exec('INSERT INTO user_notice (user_id, notice_type, title, body) VALUES (?,?,?,?)', [
    userId,
    type,
    title.slice(0, 200),
    body?.slice(0, 1000) ?? null,
  ]);
}
export async function list(userId: number) {
  return q('SELECT * FROM user_notice WHERE user_id=? ORDER BY notice_id DESC LIMIT 50', [userId]);
}
export async function markRead(userId: number, id?: number) {
  await exec(`UPDATE user_notice SET is_read=TRUE WHERE user_id=? ${id ? 'AND notice_id=?' : ''}`, id ? [userId, id] : [userId]);
}
