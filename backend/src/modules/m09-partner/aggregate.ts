import { q, exec, one } from '../../config/db.js';
import { cfg } from '../../common/settings.js';
import { recordGate, clearGate } from '../m00-trace/service.js';

export interface Target {
  region?: string | null;
  ageBand?: string | null;
  employmentType?: string | null;
}

/** 세그먼트 집계 (FR-036·037). 임계 미달 세그먼트는 수치를 모두 제외하고 G5 기록 */
export async function aggregate(requestId: number, t: Target) {
  const where: string[] = ['occurred_at >= NOW() - INTERVAL 90 DAY'],
    params: any[] = [];
  if (t.region) {
    where.push('region=?');
    params.push(t.region);
  }
  if (t.ageBand) {
    where.push('age_band=?');
    params.push(t.ageBand);
  }
  if (t.employmentType) {
    where.push('employment_type=?');
    params.push(t.employmentType);
  }
  const rows = await q<any>(
    `SELECT region, age_band, employment_type, COUNT(*) AS cnt FROM user_activity WHERE ${where.join(' AND ')}
     GROUP BY region, age_band, employment_type ORDER BY cnt DESC`,
    params,
  );
  await exec('DELETE FROM demand_aggregate WHERE request_id=?', [requestId]);
  for (const r of rows) {
    const below = r.cnt < cfg().ANON_THRESHOLD;
    const level = r.cnt >= 40 ? '높음' : r.cnt >= 15 ? '중간' : '낮음';
    const ins = await exec(
      'INSERT INTO demand_aggregate (request_id, region, age_band, employment_type, interest_level, sample_count, below_threshold) VALUES (?,?,?,?,?,?,?)',
      [requestId, r.region, r.age_band, r.employment_type, below ? null : level, r.cnt, below],
    );
    if (below)
      await recordGate('G5', 'aggregate', ins.insertId, `표본 ${cfg().ANON_THRESHOLD}건 미만 세그먼트 — 집계 제공 거부 (BR-BIZ-01)`);
  }
  return view(requestId);
}

/** 응답용 — 임계 미달 행은 수치 없이 사유만 */
export async function view(requestId: number) {
  const rows = await q<any>('SELECT * FROM demand_aggregate WHERE request_id=? ORDER BY below_threshold, sample_count DESC', [requestId]);
  return rows.map((r) =>
    r.below_threshold
      ? {
          aggId: r.agg_id,
          region: r.region,
          ageBand: r.age_band,
          employmentType: r.employment_type,
          blocked: true,
          reason: `표본 부족 (임계 ${cfg().ANON_THRESHOLD}) — 수치 비공개`,
        }
      : {
          aggId: r.agg_id,
          region: r.region,
          ageBand: r.age_band,
          employmentType: r.employment_type,
          blocked: false,
          interest: r.interest_level,
          sampleCount: r.sample_count,
        },
  );
}

/** G5 재평가: 표본이 쌓인 세그먼트의 차단을 자동 해제 */
export async function reevaluate() {
  const blocked = await q<any>('SELECT * FROM demand_aggregate WHERE below_threshold=TRUE');
  let released = 0;
  for (const b of blocked) {
    const r = await one<any>(
      'SELECT COUNT(*) AS cnt FROM user_activity WHERE region=? AND age_band=? AND employment_type=? AND occurred_at >= NOW() - INTERVAL 90 DAY',
      [b.region, b.age_band, b.employment_type],
    );
    if (r.cnt >= cfg().ANON_THRESHOLD) {
      await exec("UPDATE demand_aggregate SET below_threshold=FALSE, sample_count=?, interest_level='낮음' WHERE agg_id=?", [
        r.cnt,
        b.agg_id,
      ]);
      released += await clearGate('G5', 'aggregate', b.agg_id, '자동 (표본 누적)');
    }
  }
  return { released };
}
