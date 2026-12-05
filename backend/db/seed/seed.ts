/**
 * 시드 데이터 (T012·T036 + 서비스 테스트용 대량 데이터).
 * 실제 서비스 로직(수집·추출·스크리닝·검수·일정·제휴)을 그대로 호출해 일관된 상태를 만든다.
 * 실행: npm run db:reset  (스키마 재생성 + 시드)
 */
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool, q, one, exec } from '../../src/config/db.js';
import { encrypt, emailHash } from '../../src/common/crypto.js';
import { addDays, ymd, nowSql } from '../../src/common/dday.js';
import { CATALOG, applyUrlOf, rawText } from '../../src/modules/m01-collect/connectors/catalog.js';
import { registerCollectSubscribers, runCollection } from '../../src/modules/m01-collect/service.js';
import { registerExtractSubscribers, composeRuleset } from '../../src/modules/m02-extract/service.js';
import { registerReviewQueue } from '../../src/modules/m08-review/queue.js';
import { registerCalendarSubscribers, addEvent, dispatchDue } from '../../src/modules/m07-calendar/service.js';
import { saveProfile } from '../../src/modules/m03-profile/service.js';
import { consentAndFetch, chooseFallback } from '../../src/modules/m04-mydata/service.js';
import { revoke } from '../../src/modules/m04-mydata/revoke.js';
import { screen } from '../../src/modules/m05-screening/service.js';
import { decide } from '../../src/modules/m08-review/service.js';
import { compose } from '../../src/modules/m06-explain/service.js';
import { aggregate } from '../../src/modules/m09-partner/aggregate.js';
import { run as runCampaign } from '../../src/modules/m09-partner/campaign.js';
import { recordGate, clearGate, audit } from '../../src/modules/m00-trace/service.js';
import { emit } from '../../src/common/events.js';
import type { ScopeItem } from '../../src/modules/m04-mydata/provider.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settle = () => sleep(1200);
let seed = 20261130;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const log = (...a: any[]) => console.log('[seed]', ...a);

registerCollectSubscribers();
registerExtractSubscribers();
registerReviewQueue();
registerCalendarSubscribers();

/* ---------------- 1. RBAC ---------------- */
const ROLES = [
  ['운영자', '운영자(관리자)', '수집 모니터·사용자/권한 관리·감사 로그. 시스템 관리자 역할', 1],
  ['전문가', '행정 전문가', '미검증 룰셋·정기 표본 검수, 판별 규칙 보정 승인', 0],
  ['제휴사', '제휴사', '지자체·금융사 담당자. 비식별 수요 집계·캠페인·성과 리포트', 0],
  ['청년', '청년 사용자', '프로필·마이데이터·혜택 스크리닝·해설·마감 캘린더', 0],
] as const;
const PERMS = [
  ['dashboard:view', '대시보드 보기', '공통'],
  ['policy:read', '정책 목록 열람', '공통'],
  ['explain:view', '쉬운 해설 보기', '공통'],
  ['profile:manage', '내 프로필 관리 (S1)', '청년'],
  ['mydata:manage', '마이데이터 동의·연동 (S2)', '청년'],
  ['match:screen', '혜택 스크리닝 (S3)', '청년'],
  ['calendar:manage', '마감 캘린더 (S5)', '청년'],
  ['collection:monitor', '수집 모니터 (S0)', '운영'],
  ['gate:read', '게이트 이력 열람', '운영'],
  ['audit:read', '감사 로그 열람', '운영'],
  ['review:work', '검수 워크벤치 (S6)', '전문가'],
  ['correction:approve', '보정 규칙 승인 (G4 해제)', '전문가'],
  ['partner:request', '제휴 요청·캠페인 (S7)', '제휴'],
  ['partner:admin', '전체 제휴 성과 열람', '제휴'],
  ['admin:users', '사용자·역할 부여', '관리'],
  ['admin:roles', '역할별 권한 편집', '관리'],
] as const;
const GRANTS: Record<string, string[]> = {
  운영자: [
    'dashboard:view',
    'policy:read',
    'explain:view',
    'collection:monitor',
    'gate:read',
    'audit:read',
    'partner:admin',
    'admin:users',
    'admin:roles',
  ],
  전문가: ['dashboard:view', 'policy:read', 'explain:view', 'review:work', 'correction:approve', 'gate:read'],
  제휴사: ['dashboard:view', 'policy:read', 'partner:request'],
  청년: ['dashboard:view', 'policy:read', 'explain:view', 'profile:manage', 'mydata:manage', 'match:screen', 'calendar:manage'],
};
for (const [code, name, desc, admin] of ROLES)
  await exec('INSERT INTO rbac_role (role_code, name, description, is_admin) VALUES (?,?,?,?)', [code, name, desc, admin]);
for (const [code, name, cat] of PERMS)
  await exec('INSERT INTO rbac_permission (perm_code, name, category) VALUES (?,?,?)', [code, name, cat]);
for (const [role, perms] of Object.entries(GRANTS))
  for (const p of perms) await exec('INSERT INTO rbac_role_permission (role_code, perm_code) VALUES (?,?)', [role, p]);
log('rbac', ROLES.length, 'roles', PERMS.length, 'perms');

/* ---------------- 2. 기준 데이터 ---------------- */
for (const [name, type, url] of [
  ['온통청년', '온통청년', 'https://www.youthcenter.go.kr'],
  ['보조금24', '보조금24', 'https://www.gov.kr/portal/rcvfvrSvc'],
  ['공공데이터포털', '공공데이터포털', 'https://www.data.go.kr'],
])
  await exec('INSERT INTO data_source (name, source_type, base_url, last_run_at) VALUES (?,?,?,?)', [name, type, url, nowSql()]);
const partners = [
  ['지자체', '충청남도 청년정책과'],
  ['지자체', '대전광역시 청년정책과'],
  ['금융사', '한빛은행(가상)'],
  ['금융사', '새솔저축은행(가상)'],
];
for (const [t, n] of partners) await exec('INSERT INTO partner (partner_type, name) VALUES (?,?)', [t, n]);

/* ---------------- 3. 계정 ---------------- */
const hash = async (p: string) => bcrypt.hash(p, 10);
const userIds: Record<string, number> = {};
async function addUser(loginId: string, pw: string, role: string, name: string, partnerId: number | null = null, promo = false) {
  const email = `${loginId}@ypm-demo.kr`;
  const r = await exec(
    'INSERT INTO app_user (role, login_id, password_hash, display_name, email_enc, email_hash, partner_id, promo_consent, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [
      role,
      loginId,
      await hash(pw),
      name,
      encrypt(email),
      emailHash(email),
      partnerId,
      promo,
      `${ymd(addDays(new Date(), -Math.floor(rnd() * 60) - 1))} 10:00:00`,
    ],
  );
  userIds[loginId] = r.insertId;
  return r.insertId;
}
// 관리자(운영자) 계정 비밀번호는 공개하지 않는다 (R2-8). backend/.env 의 SEED_ADMIN_PASSWORD 로 정하고, 없으면 무작위로 만들어 한 번만 출력한다
const adminPw = process.env.SEED_ADMIN_PASSWORD || `${randomBytes(9).toString('base64url')}!`;
if (!process.env.SEED_ADMIN_PASSWORD) console.log(`[seed] SEED_ADMIN_PASSWORD 가 없어 관리자 비밀번호를 새로 만들었어요: ${adminPw}`);
await addUser('admin', adminPw, '운영자', '김운영');
await addUser('ops', adminPw, '운영자', '이관제');
await addUser('expert', 'expert1234!', '전문가', '박검수');
await addUser('expert2', 'expert1234!', '전문가', '최행정');
await addUser('partner', 'partner1234!', '제휴사', '정지자체', 1);
await addUser('partner2', 'partner1234!', '제휴사', '한담당', 2);
await addUser('bank', 'partner1234!', '제휴사', '윤금융', 3);
await addUser('demo', 'demo1234!', '청년', '청년데모', null, true);
const FAMILY = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황'];
const GIVEN = [
  '민준',
  '서연',
  '도윤',
  '하은',
  '시우',
  '지우',
  '예준',
  '수아',
  '주원',
  '지호',
  '서윤',
  '하준',
  '유진',
  '건우',
  '채원',
  '현우',
  '지민',
  '다은',
  '우진',
  '소율',
];
const youth: number[] = [userIds.demo];
for (let i = 1; i <= 48; i++)
  youth.push(await addUser(`youth${String(i).padStart(2, '0')}`, 'user1234!', '청년', pick(FAMILY) + pick(GIVEN), null, rnd() < 0.6));
log('users', Object.keys(userIds).length);

/* ---------------- 4. 정책·공고·룰셋 (M01→M02 경로) ---------------- */
const srcId = Object.fromEntries((await q<any>('SELECT source_id, source_type FROM data_source')).map((s) => [s.source_type, s.source_id]));
const today = new Date();
const docIds: number[] = [];
for (const [i, a] of CATALOG.entries()) {
  const created = addDays(today, -Math.floor((i / CATALOG.length) * 25) - 1);
  const deadline = ymd(addDays(today, a.deadlineOffset));
  const p = await exec(
    "INSERT INTO policy (source_id, external_code, title, agency, region, category, benefit_summary, apply_url, policy_status, current_deadline, created_at) VALUES (?,?,?,?,?,?,?,?,'수집',?,?)",
    [
      srcId[a.sourceType],
      a.externalCode,
      a.title,
      a.agency,
      a.region,
      a.category,
      a.benefit,
      applyUrlOf(a),
      deadline,
      `${ymd(created)} 0${i % 9}:30:00`,
    ],
  );
  const d = await exec(
    "INSERT INTO announcement_doc (policy_id, file_type, raw_uri, raw_text, revision_no, collect_status, collected_at) VALUES (?,?,?,?,1,'수집완료',?)",
    [
      p.insertId,
      a.fileType,
      `https://data.example.go.kr/${a.sourceType}/${a.externalCode}.${a.fileType.toLowerCase()}`,
      rawText(a, deadline, ymd(addDays(created, -3))),
      `${ymd(created)} 06:00:00`,
    ],
  );
  await exec("INSERT INTO deadline_history (policy_id, deadline_date, change_type, changed_at) VALUES (?,?,'신규',?)", [
    p.insertId,
    deadline,
    `${ymd(created)} 06:00:00`,
  ]);
  docIds.push(d.insertId);
}
// 수집 실패 공고 1건 (G0 근거)
{
  const p = await exec(
    "INSERT INTO policy (source_id, external_code, title, agency, region, category, policy_status) VALUES (?,?,?,?,?,?,'수집')",
    [srcId['공공데이터포털'], 'PD-2026-3399', '계룡 청년 정착 지원(원문 수집 실패)', '계룡시', '충남 계룡', '복지'],
  );
  await exec("INSERT INTO announcement_doc (policy_id, file_type, raw_uri, collect_status) VALUES (?,?,?,'수집실패')", [
    p.insertId,
    'HWP',
    'https://data.example.go.kr/공공데이터포털/PD-2026-3399.hwp',
  ]);
}
for (const d of docIds) await composeRuleset(d);
await settle();
log('policies', CATALOG.length + 1, 'rulesets composed');

/* ---------------- 5. 전문가 검수: 신뢰도 미달(검증필요) 건 일부를 적합 판정 → 검증됨 ---------------- */
const expertId = userIds.expert;
const pend = await q<any>(
  "SELECT rt.review_id, rs.verification_status FROM review_task rt JOIN eligibility_ruleset rs ON rs.ruleset_id=rt.ruleset_id WHERE rt.task_status<>'완료' ORDER BY rt.review_id",
);
let verified = 0;
for (const t of pend.filter((x) => x.verification_status === '검증필요')) {
  if (rnd() < 0.45) {
    await decide(expertId, '박검수', { reviewId: t.review_id, verdict: '적합' });
    verified++;
  }
}
await settle();
log('verified', verified);

/* ---------------- 6. 조기마감 변동 이력 ---------------- */
const changeTargets = await q<any>(
  'SELECT policy_id, current_deadline FROM policy WHERE current_deadline > CURDATE() + INTERVAL 8 DAY ORDER BY policy_id LIMIT 4',
);
for (const [i, c] of changeTargets.entries()) {
  const next = ymd(addDays(c.current_deadline, -(3 + i)));
  await exec(
    'INSERT INTO deadline_history (policy_id, deadline_date, prev_deadline_date, budget_exhaust_rate, change_type, changed_at) VALUES (?,?,?,?,?,?)',
    [
      c.policy_id,
      next,
      c.current_deadline,
      i % 2 ? 92.5 : null,
      i % 2 ? '예산소진' : '조기마감',
      `${ymd(addDays(today, -i - 1))} 07:10:00`,
    ],
  );
  await exec('UPDATE policy SET current_deadline=? WHERE policy_id=?', [next, c.policy_id]);
}

/* ---------------- 7. 프로필 ---------------- */
const RES = [
  '충남 천안시',
  '충남 천안시',
  '충남 아산시',
  '충남 공주시',
  '충남 논산시',
  '충남 서산시',
  '충남 당진시',
  '충남 보령시',
  '충남 홍성군',
  '대전 유성구',
  '대전 서구',
  '대전 중구',
  '세종 한솔동',
  '세종 도담동',
  '서울 관악구',
  '경기 수원시',
];
const EMP = ['재직', '구직', '학생', '기타'] as const;
await saveProfile(
  userIds.demo,
  { birthYm: '2000-03', age: null, residence: '충남 천안시', householdSize: 1, employmentType: '구직' },
  false,
);
const incomplete: number[] = [];
for (const [i, uid] of youth.slice(1).entries()) {
  const age = 19 + Math.floor(rnd() * 16);
  const by = today.getFullYear() - age;
  const input = {
    birthYm: `${by}-${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}`,
    age,
    residence: pick(RES),
    householdSize: 1 + Math.floor(rnd() * 4),
    employmentType: pick(EMP),
  };
  if (i % 16 === 7) {
    await saveProfile(uid, { ...input, householdSize: null }, false);
    incomplete.push(uid);
    continue;
  } // G2 차단 사례
  await saveProfile(uid, input, false);
}
log('profiles', youth.length - incomplete.length, 'complete,', incomplete.length, 'blocked by G2');

/* ---------------- 8. 마이데이터 ---------------- */
const ITEMS: ScopeItem[] = ['소득분위', '건보료', '주거형태'];
await consentAndFetch(userIds.demo, ['소득분위', '주거형태']);
for (const uid of youth.slice(1)) {
  if (incomplete.includes(uid)) continue;
  const r = rnd();
  if (r < 0.5) await consentAndFetch(uid, ITEMS.filter(() => rnd() < 0.75).length ? ITEMS.filter(() => rnd() < 0.8) : ['소득분위']);
  else if (r < 0.7) await chooseFallback(uid);
}
const revokeUsers = await q<any>(
  "SELECT user_id, consent_id FROM mydata_consent WHERE consent_status='동의' AND user_id<>? ORDER BY consent_id DESC LIMIT 3",
  [userIds.demo],
);
for (const [i, r] of revokeUsers.entries()) await revoke(r.user_id, r.consent_id, i === 0 ? undefined : ['건보료']);
log('mydata consents', (await one<any>('SELECT COUNT(*) n FROM mydata_consent')).n);

/* ---------------- 9. 스크리닝 ---------------- */
const matchable = (await q<any>('SELECT user_id FROM user_profile WHERE matchable_flag=TRUE')).map((r) => r.user_id);
for (const uid of matchable) await screen(uid);
await settle();
log('screened', matchable.length, 'users ·', (await one<any>('SELECT COUNT(*) n FROM match_result')).n, 'match rows');

/* ---------------- 10. 캘린더 ---------------- */
for (const uid of matchable) {
  const ms = await q<any>(
    "SELECT mr.match_id FROM match_result mr JOIN policy p ON p.policy_id=mr.policy_id WHERE mr.user_id=? AND mr.is_latest=TRUE AND mr.fit_result<>'부적합' AND p.current_deadline>=CURDATE() ORDER BY mr.priority_rank LIMIT 4",
    [uid],
  );
  const n = uid === userIds.demo ? 3 : Math.floor(rnd() * 4);
  for (const m of ms.slice(0, n)) {
    try {
      await addEvent(uid, m.match_id, rnd() < 0.5 ? 'Google' : null);
    } catch {
      /* 중복 등 무시 */
    }
  }
}
// 과거 시점 알림 일부를 도래시켜 발송 기록 생성
await exec(
  "UPDATE notification_schedule SET scheduled_at=NOW() - INTERVAL 1 HOUR WHERE noti_status='설정됨' AND stage='D-7' AND scheduled_at < NOW() + INTERVAL 3 DAY",
);
const disp = await dispatchDue();
// 캘린더 등록 이후 마감 변동 → 등록자 전원 갱신 (FR-030)
const ch = await one<any>(
  "SELECT ce.policy_id, p.current_deadline FROM calendar_event ce JOIN policy p ON p.policy_id=ce.policy_id WHERE ce.reg_status<>'취소' AND p.current_deadline > CURDATE() + INTERVAL 6 DAY GROUP BY ce.policy_id, p.current_deadline ORDER BY COUNT(*) DESC LIMIT 1",
);
if (ch) {
  const next = ymd(addDays(ch.current_deadline, -4));
  await exec(
    "INSERT INTO deadline_history (policy_id, deadline_date, prev_deadline_date, change_type, changed_at) VALUES (?,?,?,'조기마감',?)",
    [ch.policy_id, next, ch.current_deadline, nowSql()],
  );
  await exec('UPDATE policy SET current_deadline=? WHERE policy_id=?', [next, ch.policy_id]);
  emit('deadline.changed', { policyId: ch.policy_id, prev: ch.current_deadline, next, changeType: '조기마감' });
}
await settle();
log('calendar events', (await one<any>('SELECT COUNT(*) n FROM calendar_event')).n, '· notis sent', disp.sent);

/* ---------------- 11. 검수 판정·보정 (G4) ---------------- */
const samples = await q<any>(
  "SELECT rt.review_id, rs.policy_id FROM review_task rt JOIN eligibility_ruleset rs ON rs.ruleset_id=rt.ruleset_id WHERE rt.sample_type='정기표본' AND rt.task_status<>'완료' LIMIT 6",
);
for (const [i, s] of samples.entries()) {
  if (i < 2) await decide(userIds.expert2, '최행정', { reviewId: s.review_id, verdict: '적합' });
  else if (i === 2) await decide(userIds.expert2, '최행정', { reviewId: s.review_id, verdict: '보류' });
}
// 오매칭 + 보정 규칙: 나이 상한 34세 공유 규칙 → 여러 정책 영향 → G4 차단 대기
const shared = await one<any>(
  "SELECT rt.review_id FROM review_task rt JOIN eligibility_ruleset rs ON rs.ruleset_id=rt.ruleset_id JOIN eligibility_rule r ON r.ruleset_id=rs.ruleset_id WHERE rt.task_status<>'완료' AND r.rule_type='나이' AND r.comparator='<=' AND r.threshold_num=34 LIMIT 1",
);
if (shared)
  await decide(expertId, '박검수', {
    reviewId: shared.review_id,
    verdict: '오매칭',
    reason: '공고 원문은 "만 34세 이하(병역 이행 시 최대 39세)"로, 병역 연장 조건이 누락됨',
    correction: { ruleType: '나이', comparator: '<=', thresholdNum: 35, thresholdText: null },
  });
// 오매칭 + 단일 정책 보정 → 즉시 승인·반영
const single = await one<any>(
  "SELECT rt.review_id FROM review_task rt JOIN eligibility_ruleset rs ON rs.ruleset_id=rt.ruleset_id JOIN eligibility_rule r ON r.ruleset_id=rs.ruleset_id WHERE rt.task_status<>'완료' AND r.rule_type='가구원수' LIMIT 1",
);
if (single)
  await decide(expertId, '박검수', {
    reviewId: single.review_id,
    verdict: '오매칭',
    reason: '가구원 기준은 "이하"가 아니라 "미만"으로 공고됨',
    correction: { ruleType: '가구원수', comparator: '<=', thresholdNum: 1, thresholdText: null },
  });
// 운영자 검수 요청 표시 (C6)
const hold = await q<any>("SELECT ruleset_id FROM eligibility_ruleset WHERE verification_status='보류' AND is_current=TRUE LIMIT 2");
for (const h of hold) await exec("UPDATE review_task SET requested=TRUE WHERE ruleset_id=? AND task_status<>'완료'", [h.ruleset_id]);
await settle();
log('verdicts', (await one<any>('SELECT COUNT(*) n FROM review_verdict')).n);

/* ---------------- 12. 수집 실행 이력 14일 + 실제 수집 1회 ---------------- */
const sources = await q<any>('SELECT source_id, name FROM data_source');
for (let d = 13; d >= 1; d--) {
  for (const h of [0, 6, 12, 18]) {
    for (const s of sources) {
      const fail = rnd() < 0.06;
      const nw = fail ? 0 : rnd() < 0.3 ? 1 + Math.floor(rnd() * 3) : 0,
        chg = fail ? 0 : rnd() < 0.2 ? 1 : 0;
      const start = `${ymd(addDays(today, -d))} ${String(h).padStart(2, '0')}:00:0${s.source_id}`;
      const r = await exec(
        'INSERT INTO collection_run (source_id, started_at, finished_at, run_status, new_cnt, changed_cnt, failed_cnt, log_text) VALUES (?,?,?,?,?,?,?,?)',
        [
          s.source_id,
          start,
          start.replace(':00:0', ':02:1'),
          fail ? '연기' : nw + chg ? '성공' : '변동없음',
          nw,
          chg,
          fail ? 1 : 0,
          fail ? '재시도 2회 실패: API 응답 시간 초과 (HTTP 504)' : `스케줄러 실행 · 신규 ${nw} · 변동 ${chg}`,
        ],
      );
      if (fail) {
        const g = await recordGate('G0', 'source', s.source_id, `${s.name} 수집 실패 — 이번 주기 연기 (HTTP 504)`);
        await exec("UPDATE gate_event SET raised_at=?, released_at=?, release_actor='자동 (다음 주기 재개)' WHERE gate_event_id=?", [
          start,
          `${start.slice(0, 11)}${String(h + 6 > 23 ? 23 : h + 6).padStart(2, '0')}:00:00`,
          g,
        ]);
      }
      void r;
    }
  }
}
await runCollection('시드 초기 수집');
await settle();
// 현재 진행 중인 G0 1건 (S0 최상단 활성 차단 시연)
await exec("UPDATE data_source SET source_state='실패' WHERE source_type='공공데이터포털'");
await exec(
  "INSERT INTO collection_run (source_id, started_at, finished_at, run_status, failed_cnt, log_text) VALUES (?,?,?,'연기',1,'재시도 2회 실패: 인증키 만료 (HTTP 401)')",
  [srcId['공공데이터포털'], nowSql(), nowSql()],
);
await recordGate('G0', 'source', srcId['공공데이터포털'], '공공데이터포털 수집 실패 — 이번 주기 연기 (인증키 만료 HTTP 401)');
log('collection runs', (await one<any>('SELECT COUNT(*) n FROM collection_run')).n);

/* ---------------- 13. 쉬운 해설 ---------------- */
const forExplain = await q<any>(
  'SELECT p.policy_id FROM policy p JOIN eligibility_ruleset rs ON rs.policy_id=p.policy_id AND rs.is_current=TRUE ORDER BY p.policy_id LIMIT 14',
);
for (const p of forExplain) await compose(p.policy_id, null);
log('explanations', forExplain.length);

/* ---------------- 14. 비식별 활동 (90일) ---------------- */
const profs = await q<any>('SELECT age, residence, employment_type FROM user_profile WHERE matchable_flag=TRUE');
const policyIds = (await q<any>('SELECT policy_id FROM policy')).map((p) => p.policy_id);
const { ageBand, regionOf } = await import('../../src/common/http.js');
const ACTS = ['조회', '조회', '조회', '해설', '일정등록', '캠페인반응'] as const;
const vals: any[] = [];
for (let i = 0; i < 900; i++) {
  const p = pick(profs);
  vals.push([
    regionOf(p.residence),
    ageBand(p.age),
    p.employment_type,
    pick(policyIds),
    pick(ACTS),
    `${ymd(addDays(today, -Math.floor(rnd() * 88)))} ${String(8 + Math.floor(rnd() * 14)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}:00`,
  ]);
}
// 희소 세그먼트 (G5 사례)
vals.push(['충북', '30-34', '기타', policyIds[0], '조회', nowSql()], ['충북', '30-34', '기타', policyIds[1], '해설', nowSql()]);
await pool.query('INSERT INTO user_activity (region, age_band, employment_type, policy_id, action, occurred_at) VALUES ?', [vals]);
log('activities', vals.length);

/* ---------------- 15. 제휴 요청·집계·캠페인 ---------------- */
async function partnerRequest(loginId: string, type: '타겟홍보' | '중개', target: any, campaignTitle?: string) {
  const u = await one<any>('SELECT user_id, partner_id FROM app_user WHERE login_id=?', [loginId]);
  const r = await exec('INSERT INTO partnership_request (partner_id, request_type, target_condition, received_at) VALUES (?,?,?,?)', [
    u.partner_id,
    type,
    JSON.stringify(target),
    nowSql(),
  ]);
  await aggregate(r.insertId, target);
  if (campaignTitle) {
    try {
      await runCampaign(r.insertId, u.partner_id, campaignTitle, u.user_id);
    } catch (e: any) {
      log('campaign skipped', e.message);
    }
  }
  await audit('제휴요청', u.user_id, 'partnership_request', r.insertId);
}
await partnerRequest('partner', '타겟홍보', { region: '충남' }, '충남 청년 교통비 지원 신청 안내');
await partnerRequest('partner', '타겟홍보', { region: '충남', employmentType: '구직' }, '충남 청년 구직활동 지원금 마감 임박');
await partnerRequest('partner', '타겟홍보', { region: '충북' });
await partnerRequest('partner2', '타겟홍보', { region: '대전' }, '대전 청년 희망통장 모집');
await partnerRequest('bank', '중개', { ageBand: '25-29' }, '청년도약계좌 연계 우대금리 상품 추천');
await partnerRequest('bank', '중개', { ageBand: '19-24', employmentType: '학생' });
log(
  'partnership requests',
  (await one<any>('SELECT COUNT(*) n FROM partnership_request')).n,
  '· campaigns',
  (await one<any>('SELECT COUNT(*) n FROM campaign')).n,
);

await settle();
await sleep(1500);
const [summary] =
  await q<any>(`SELECT (SELECT COUNT(*) FROM app_user) users, (SELECT COUNT(*) FROM policy) policies, (SELECT COUNT(*) FROM eligibility_ruleset) rulesets,
  (SELECT COUNT(*) FROM match_result WHERE is_latest) matches, (SELECT COUNT(*) FROM gate_event) gates, (SELECT COUNT(*) FROM v_open_gate) open_gates,
  (SELECT COUNT(*) FROM review_task) reviews, (SELECT COUNT(*) FROM user_notice) notices, (SELECT COUNT(*) FROM audit_log) audits`);
log('DONE', JSON.stringify(summary));
void clearGate;
await pool.end();
process.exit(0);
