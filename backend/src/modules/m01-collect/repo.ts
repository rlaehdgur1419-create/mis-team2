import { exec } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';

/** collection_run 실행 기록 (F-08) */
export async function startRun(sourceId: number) {
  return (await exec("INSERT INTO collection_run (source_id, started_at, run_status) VALUES (?,?,'진행중')", [sourceId, nowSql()]))
    .insertId;
}
export async function finishRun(runId: number, status: string, n: { new: number; changed: number; failed: number }, log: string) {
  await exec('UPDATE collection_run SET finished_at=?, run_status=?, new_cnt=?, changed_cnt=?, failed_cnt=?, log_text=? WHERE run_id=?', [
    nowSql(),
    status,
    n.new,
    n.changed,
    n.failed,
    log.slice(0, 2000),
    runId,
  ]);
}
