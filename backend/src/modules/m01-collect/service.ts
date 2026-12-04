import { q, one, exec, tx } from '../../config/db.js';
import { nowSql } from '../../common/dday.js';
import { cfg } from '../../common/settings.js';
import { emit, on } from '../../common/events.js';
import { recordGate, clearGate, audit } from '../m00-trace/service.js';
import { connectors, type FetchedItem } from './connectors/index.js';
import { applyUrlOf } from './connectors/catalog.js';
import { startRun, finishRun } from './repo.js';

let running = false;

/**
 * 수집 실행 (FR-004~006). 출처 단위로 재시도 후 실패하면 이번 주기 연기 + G0.
 * 충남·대전·세종 공고를 먼저 처리한다.
 */
export async function runCollection(trigger = '스케줄러') {
  if (running) return { skipped: true };
  running = true;
  const summary: any[] = [];
  try {
    for (const con of connectors) {
      const src = await one<any>('SELECT * FROM data_source WHERE source_type=?', [con.sourceType]);
      if (!src) continue;
      const runId = await startRun(src.source_id);
      const known = new Map(
        (await q<any>('SELECT external_code, current_deadline FROM policy WHERE source_id=?', [src.source_id])).map((r) => [
          r.external_code,
          r.current_deadline,
        ]),
      );
      let items: FetchedItem[] | null = null,
        lastErr = '';
      for (let i = 0; i <= cfg().COLLECT_RETRY && !items; i++) {
        try {
          items = await con.fetch(known);
        } catch (e: any) {
          lastErr = e.message;
        }
      }
      if (!items) {
        await finishRun(runId, '연기', { new: 0, changed: 0, failed: 1 }, `재시도 ${cfg().COLLECT_RETRY}회 실패: ${lastErr}`);
        await exec("UPDATE data_source SET source_state='실패', last_run_at=? WHERE source_id=?", [nowSql(), src.source_id]);
        await recordGate('G0', 'source', src.source_id, `${src.name} 수집 실패 — 이번 주기 연기 (${lastErr})`);
        summary.push({ source: src.name, status: '연기' });
        continue;
      }
      await clearGate('G0', 'source', src.source_id, '자동 (다음 주기 재개)');
      items.sort(
        (a, b) =>
          Number(!cfg().PRIORITY_REGIONS.some((r) => a.a.region.includes(r))) -
          Number(!cfg().PRIORITY_REGIONS.some((r) => b.a.region.includes(r))),
      );
      const n = { new: 0, changed: 0, failed: 0 };
      const newPolicies: number[] = [],
        newDocs: number[] = [];
      for (const it of items) {
        const r = await upsert(src.source_id, it);
        if (r.kind === 'new') {
          n.new++;
          newPolicies.push(r.policyId);
          newDocs.push(r.docId!);
        }
        if (r.kind === 'changed') n.changed++;
      }
      const status = n.new + n.changed ? '성공' : '변동없음';
      await finishRun(runId, status, n, `${trigger} 실행 · 신규 ${n.new} · 변동 ${n.changed}`);
      await exec("UPDATE data_source SET source_state='정상', last_run_at=? WHERE source_id=?", [nowSql(), src.source_id]);
      if (newDocs.length) emit('collect.completed', { policyIds: newPolicies, docIds: newDocs });
      summary.push({ source: src.name, status, ...n });
    }
    await audit('수집실행', null, 'collection', null, `${trigger}: ${JSON.stringify(summary)}`);
    return { summary };
  } finally {
    running = false;
  }
}

async function upsert(sourceId: number, it: FetchedItem) {
  const a = it.a;
  const cur = await one<any>('SELECT policy_id, current_deadline FROM policy WHERE source_id=? AND external_code=?', [
    sourceId,
    a.externalCode,
  ]);
  const now = nowSql();
  if (!cur) {
    return tx(async (c) => {
      const p = await exec(
        "INSERT INTO policy (source_id, external_code, title, agency, region, category, benefit_summary, apply_url, policy_status, current_deadline) VALUES (?,?,?,?,?,?,?,?,'수집',?)",
        [
          sourceId,
          a.externalCode,
          a.title,
          a.agency,
          a.region,
          a.category,
          a.benefit,
          applyUrlOf(a),
          it.deadline,
        ],
        c,
      );
      const d = await exec(
        "INSERT INTO announcement_doc (policy_id, file_type, raw_uri, raw_text, revision_no, collect_status, collected_at) VALUES (?,?,?,?,1,'수집완료',?)",
        [p.insertId, a.fileType, it.rawUri, it.rawText, now],
        c,
      );
      await exec(
        "INSERT INTO deadline_history (policy_id, deadline_date, change_type, changed_at) VALUES (?,?,'신규',?)",
        [p.insertId, it.deadline, now],
        c,
      );
      return { kind: 'new' as const, policyId: p.insertId, docId: d.insertId };
    });
  }
  if (cur.current_deadline !== it.deadline) {
    const type = it.budgetRate != null ? '예산소진' : it.deadline < (cur.current_deadline ?? '') ? '조기마감' : '수정공고';
    await tx(async (c) => {
      // deadline_history는 누적만 (삭제 없음, FR-007)
      await exec(
        'INSERT INTO deadline_history (policy_id, deadline_date, prev_deadline_date, budget_exhaust_rate, change_type, changed_at) VALUES (?,?,?,?,?,?)',
        [cur.policy_id, it.deadline, cur.current_deadline, it.budgetRate, type, now],
        c,
      );
      await exec('UPDATE policy SET current_deadline=? WHERE policy_id=?', [it.deadline, cur.policy_id], c);
    });
    emit('deadline.changed', { policyId: cur.policy_id, prev: cur.current_deadline, next: it.deadline, changeType: type });
    return { kind: 'changed' as const, policyId: cur.policy_id };
  }
  return { kind: 'same' as const, policyId: cur.policy_id };
}

/** M02 룰셋 결과에 따라 정책 상태 전이 (policy 테이블 소유자 = M01) */
export function registerCollectSubscribers() {
  on('ruleset.composed', async ({ policyId, status }) => {
    await exec('UPDATE policy SET policy_status=? WHERE policy_id=?', [status === '보류' ? '정형' : '반영', policyId]);
  });
  on('ruleset.verified', async ({ policyId }) => {
    await exec("UPDATE policy SET policy_status='반영' WHERE policy_id=?", [policyId]);
  });
}

/** S0 운영자 대시보드 (FR-012) */
export async function dashboard() {
  const [kpi] = await q<any>(`SELECT
      (SELECT COUNT(*) FROM policy) AS total,
      (SELECT COUNT(*) FROM policy WHERE DATE(created_at)=CURDATE()) AS today_new,
      (SELECT COUNT(*) FROM deadline_history WHERE change_type<>'신규' AND changed_at >= NOW() - INTERVAL 7 DAY) AS changed_7d,
      (SELECT COUNT(*) FROM policy WHERE current_deadline >= CURDATE()) AS open_cnt`);
  const [queue] = await q<any>('SELECT * FROM v_collection_queue');
  const pipeline = await q<any>('SELECT policy_status AS stage, COUNT(*) AS cnt FROM policy GROUP BY policy_status');
  const verification = await q<any>(
    'SELECT verification_status AS status, COUNT(*) AS cnt FROM eligibility_ruleset WHERE is_current=TRUE GROUP BY verification_status',
  );
  const sources = await q<any>(`SELECT s.*, (SELECT COUNT(*) FROM policy p WHERE p.source_id=s.source_id) AS policy_cnt,
      (SELECT run_status FROM collection_run r WHERE r.source_id=s.source_id ORDER BY run_id DESC LIMIT 1) AS last_status FROM data_source s`);
  const regions = await q<any>(
    "SELECT SUBSTRING_INDEX(region,' ',1) AS region, COUNT(*) AS cnt FROM policy GROUP BY SUBSTRING_INDEX(region,' ',1) ORDER BY cnt DESC",
  );
  const changes = await q<any>(`SELECT dh.*, p.title FROM deadline_history dh JOIN policy p ON p.policy_id=dh.policy_id
      WHERE dh.change_type<>'신규' ORDER BY dh.changed_at DESC LIMIT 10`);
  const recent =
    await q<any>(`SELECT p.policy_id, p.title, p.agency, p.region, p.policy_status, p.current_deadline, p.created_at, s.name AS source,
      rs.verification_status, rs.confidence_score FROM policy p JOIN data_source s ON s.source_id=p.source_id
      LEFT JOIN eligibility_ruleset rs ON rs.policy_id=p.policy_id AND rs.is_current=TRUE ORDER BY p.created_at DESC, p.policy_id DESC LIMIT 12`);
  const runs = await q<any>(
    'SELECT r.*, s.name AS source FROM collection_run r LEFT JOIN data_source s ON s.source_id=r.source_id ORDER BY r.run_id DESC LIMIT 15',
  );
  const daily =
    await q<any>(`SELECT DATE(started_at) AS day, SUM(new_cnt) AS new_cnt, SUM(changed_cnt) AS changed_cnt, SUM(run_status='연기') AS failed_cnt
      FROM collection_run WHERE started_at >= CURDATE() - INTERVAL 13 DAY GROUP BY DATE(started_at) ORDER BY day`);
  const gates = await q<any>(`SELECT g.*,
      (SELECT MAX(rt.requested) FROM review_task rt WHERE g.subject_type='ruleset' AND rt.ruleset_id=g.subject_id AND rt.task_status<>'완료') AS requested,
      COALESCE((SELECT CONCAT(p.external_code,' ',p.title) FROM eligibility_ruleset rs JOIN policy p ON p.policy_id=rs.policy_id WHERE g.subject_type='ruleset' AND rs.ruleset_id=g.subject_id),
               (SELECT s.name FROM data_source s WHERE g.subject_type='source' AND s.source_id=g.subject_id)) AS subject_label
     FROM v_open_gate g WHERE g.gate_code IN ('G0','G1') ORDER BY g.raised_at DESC`);
  const gateHistory = await q<any>(
    "SELECT * FROM gate_event WHERE gate_code IN ('G0','G1') ORDER BY COALESCE(released_at, raised_at) DESC LIMIT 15",
  );
  return { kpi: { ...kpi, ...queue }, pipeline, verification, sources, regions, changes, recent, runs, daily, gates, gateHistory };
}
