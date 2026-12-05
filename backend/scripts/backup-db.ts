/**
 * DB 백업 (plan R-205) — mysqldump가 없는 환경용.
 * 테이블마다 CREATE TABLE과 INSERT를 SQL 파일로 쓰고, 뷰 정의도 함께 남긴다.
 * 접속 정보는 backend/.env(env.ts)에서만 읽고 출력하지 않는다.
 *
 * 실행: cd backend && npx tsx scripts/backup-db.ts            → ../backup/ypm-YYYYMMDD-HHMM.sql
 *       cd backend && npx tsx scripts/backup-db.ts --counts   → 행 수만 출력(백업 안 함)
 * 복원: 파일을 MariaDB 클라이언트로 실행한다(기존 테이블을 DROP 후 다시 만든다).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';

const COUNT_TABLES = ['app_user', 'user_profile', 'mydata_consent', 'mydata_value', 'match_result', 'calendar_event', 'self_income'];

const here = path.dirname(fileURLToPath(import.meta.url));
const c = await mysql.createConnection({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  dateStrings: true,
});

const counts: Record<string, number> = {};
for (const t of COUNT_TABLES) {
  const [r] = await c.query<any[]>(`SELECT COUNT(*) n FROM \`${t}\``);
  counts[t] = Number(r[0].n);
}

if (process.argv.includes('--counts')) {
  console.log(JSON.stringify(counts));
  await c.end();
  process.exit(0);
}

const d = new Date();
const p2 = (n: number) => String(n).padStart(2, '0');
const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`; // 서버 현지 시각
const dir = path.resolve(here, '../../backup');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `ypm-${stamp}.sql`);
const out = fs.createWriteStream(file);
const w = (s: string) => out.write(s + '\n');

w(`-- YPM backup ${new Date().toISOString()} (database: ${env.DB_NAME})`);
w('SET NAMES utf8mb4;');
w('SET FOREIGN_KEY_CHECKS=0;');

const [tables] = await c.query<any[]>(
  'SELECT table_name AS name, table_type AS type FROM information_schema.tables WHERE table_schema=DATABASE() ORDER BY table_type, table_name',
);
let rowsTotal = 0;
for (const { name, type } of tables) {
  if (type !== 'BASE TABLE') continue;
  const [[ct]] = await c.query<any[]>(`SHOW CREATE TABLE \`${name}\``);
  w(`\nDROP TABLE IF EXISTS \`${name}\`;`);
  w(`${ct['Create Table']};`);
  const [rows] = await c.query<any[]>(`SELECT * FROM \`${name}\``);
  for (const r of rows) {
    const cols = Object.keys(r)
      .map((k) => `\`${k}\``)
      .join(',');
    const vals = Object.values(r)
      .map((v) => c.escape(v))
      .join(',');
    w(`INSERT INTO \`${name}\` (${cols}) VALUES (${vals});`);
  }
  rowsTotal += rows.length;
}
for (const { name, type } of tables) {
  if (type !== 'VIEW') continue;
  const [[cv]] = await c.query<any[]>(`SHOW CREATE VIEW \`${name}\``);
  const def = String(cv['Create View']).replace(/DEFINER=`[^`]+`@`[^`]+`\s*/g, '');
  w(`\nDROP VIEW IF EXISTS \`${name}\`;`);
  w(`${def};`);
}
w('\nSET FOREIGN_KEY_CHECKS=1;');
await new Promise<void>((res) => out.end(res));
await c.end();

const size = fs.statSync(file).size;
console.log(
  `[backup] ${path.relative(path.resolve(here, '../..'), file)} · tables=${tables.filter((t) => t.type === 'BASE TABLE').length} views=${tables.filter((t) => t.type === 'VIEW').length} rows=${rowsTotal} · ${(size / 1024).toFixed(0)} KiB`,
);
console.log(`[counts] ${JSON.stringify(counts)}`);
