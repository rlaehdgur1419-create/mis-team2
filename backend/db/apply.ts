/** 스키마 적용 (멱등). --reset 이면 YPM 테이블·뷰를 지우고 다시 만든다 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const TABLES = [
  'self_income',
  'app_setting',
  'audit_log',
  'gate_event',
  'collection_run',
  'user_activity',
  'performance_metric',
  'campaign',
  'demand_aggregate',
  'partnership_request',
  'correction_rule',
  'review_verdict',
  'review_task',
  'user_notice',
  'notification_schedule',
  'calendar_event',
  'deadline_history',
  'explanation_checklist_item',
  'policy_explanation',
  'match_result',
  'consent_access_log',
  'mydata_value',
  'mydata_consent_scope',
  'mydata_consent',
  'user_profile',
  'app_user',
  'partner',
  'eligibility_rule',
  'eligibility_ruleset',
  'announcement_doc',
  'policy',
  'data_source',
  'rbac_role_permission',
  'rbac_permission',
  'rbac_role',
];
const VIEWS = [
  'v_verified_ruleset',
  'v_match_with_verification',
  'v_calendar_dday',
  'v_collection_queue',
  'v_review_queue',
  'v_open_gate',
  'v_mydata_masked',
];

const c = await mysql.createConnection({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  multipleStatements: false,
});
if (process.argv.includes('--reset')) {
  await c.query('SET FOREIGN_KEY_CHECKS=0');
  for (const v of VIEWS) await c.query(`DROP VIEW IF EXISTS ${v}`);
  for (const t of TABLES) await c.query(`DROP TABLE IF EXISTS ${t}`);
  await c.query('SET FOREIGN_KEY_CHECKS=1');
  console.log('[apply] dropped YPM objects');
}
const sql = fs.readFileSync(path.join(here, 'schema.mariadb.sql'), 'utf8').replace(/^\s*--.*$/gm, '');
const stmts = sql
  .split(/;\s*\n/)
  .map((s) => s.trim())
  .filter(Boolean);
for (const s of stmts) {
  try {
    await c.query(s);
  } catch (e: any) {
    if (e.code === 'ER_DUP_KEYNAME') continue;
    console.error('[apply] failed:', s.slice(0, 120), '\n ->', e.message);
    process.exit(1);
  }
}
const [t] = await c.query<any[]>(
  "SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'",
);
const [v] = await c.query<any[]>('SELECT COUNT(*) n FROM information_schema.views WHERE table_schema=DATABASE()');
console.log(`[apply] ok · ${stmts.length} statements · tables=${t[0].n} views=${v[0].n}`);
await c.end();
