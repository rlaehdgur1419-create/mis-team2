import { exec, one } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { cfg } from '../../common/settings.js';
import { on } from '../../common/events.js';

/** 미검증 큐·정기 표본 자동 적재 (FR-032, F-15) */
export function registerReviewQueue() {
  on('ruleset.composed', async ({ rulesetId, status }) => {
    if (status === '검증됨') return;
    if (await one("SELECT 1 FROM review_task WHERE ruleset_id=? AND task_status<>'완료'", [rulesetId])) return;
    await exec("INSERT INTO review_task (ruleset_id, sample_type, task_status, created_at) VALUES (?,'미검증큐','미검증',?)", [
      rulesetId,
      nowSql(),
    ]);
  });
  on('matches.created', async ({ matchIds }) => {
    for (const id of matchIds) {
      if (Math.random() >= cfg().SAMPLE_RATE) continue;
      const m = await one<any>('SELECT ruleset_id, fit_result FROM match_result WHERE match_id=?', [id]);
      if (!m || m.fit_result === '부적합') continue;
      await exec(
        "INSERT INTO review_task (match_id, ruleset_id, sample_type, task_status, created_at) VALUES (?,?,'정기표본','미검증',?)",
        [id, m.ruleset_id, nowSql()],
      );
    }
  });
}
