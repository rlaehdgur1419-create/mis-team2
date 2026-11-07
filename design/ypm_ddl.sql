-- ============================================================
-- 청년정책매칭플랫폼 데이터베이스 DDL (표준 SQL)
-- 생성 순서: FK 의존 위상 정렬 (참조되는 테이블 먼저)
-- 멱등: CREATE TABLE IF NOT EXISTS / CREATE OR REPLACE VIEW
-- 검증 3종:
--   (1) 무오류 실행   (2) 재실행 가능(멱등)   (3) 위반 거부 확인(파일 하단 테스트 주석)
-- 표준 SQL 기준. DBMS 전용 구문에는 사유 주석을 단다.
-- 상태 코드값은 가독성을 위해 한글 리터럴을 CHECK 에 직접 사용한다.
-- ============================================================

-- ---------- 영역 A: 수집·정형화 ----------
CREATE TABLE IF NOT EXISTS data_source (
  source_id    INTEGER PRIMARY KEY,
  name         VARCHAR(100) NOT NULL,
  source_type  VARCHAR(30)  NOT NULL
    CHECK (source_type IN ('온통청년','보조금24','공공데이터포털'))
);

CREATE TABLE IF NOT EXISTS policy (
  policy_id      INTEGER PRIMARY KEY,
  source_id      INTEGER NOT NULL REFERENCES data_source(source_id),
  external_code  VARCHAR(60) NOT NULL,
  title          VARCHAR(300) NOT NULL,
  region         VARCHAR(40),                 -- BR-COL-01: 충남·대전·세종 우선(강제 아님, 선별은 앱)
  policy_status  VARCHAR(20) NOT NULL DEFAULT '수집'
    CHECK (policy_status IN ('수집','정형','반영')),
  UNIQUE (source_id, external_code)
);

CREATE TABLE IF NOT EXISTS announcement_doc (
  doc_id         INTEGER PRIMARY KEY,
  policy_id      INTEGER NOT NULL REFERENCES policy(policy_id),
  file_type      VARCHAR(10) NOT NULL CHECK (file_type IN ('HWP','PDF')),
  raw_uri        VARCHAR(500) NOT NULL,
  revision_no    INTEGER NOT NULL DEFAULT 1,
  collect_status VARCHAR(20) NOT NULL DEFAULT '수집중'
    CHECK (collect_status IN ('수집중','수집완료','수집실패')),  -- G0 근거
  collected_at   TIMESTAMP
);

CREATE TABLE IF NOT EXISTS eligibility_ruleset (
  ruleset_id          INTEGER PRIMARY KEY,
  policy_id           INTEGER NOT NULL REFERENCES policy(policy_id),
  doc_id              INTEGER NOT NULL REFERENCES announcement_doc(doc_id),
  version             INTEGER NOT NULL DEFAULT 1,
  verification_status VARCHAR(10) NOT NULL DEFAULT '보류'
    CHECK (verification_status IN ('검증됨','검증필요','보류')),  -- G1 / BR-EXT-02
  confidence_score    NUMERIC(4,3) CHECK (confidence_score BETWEEN 0 AND 1),
  -- 자동 검증 통과 임계값은 원천 부재(§18) → 상수 CHECK 미기재
  deadline_date       DATE,
  queued_at           TIMESTAMP,               -- UC2 E1 검수 큐 등록 경위(S3 표기)
  is_current          BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (policy_id, version)
);
-- 정책당 현행 룰셋 1건 (부분 UNIQUE). 표준 SQL 미지원 DBMS 많음 →
-- PostgreSQL 전용 부분 인덱스 구문 사용 사유: 표준 UNIQUE 로는 조건부 유일성 표현 불가.
CREATE UNIQUE INDEX IF NOT EXISTS ux_ruleset_current
  ON eligibility_ruleset (policy_id) WHERE is_current = TRUE;

CREATE TABLE IF NOT EXISTS eligibility_rule (
  rule_id        INTEGER PRIMARY KEY,
  ruleset_id     INTEGER NOT NULL REFERENCES eligibility_ruleset(ruleset_id),
  rule_type      VARCHAR(10) NOT NULL CHECK (rule_type IN ('나이','소득','거주')), -- BR-EXT-01
  comparator     VARCHAR(10) CHECK (comparator IN ('>=','<=','=','IN')),
  threshold_num  NUMERIC(14,2),
  threshold_text VARCHAR(200)
);

-- ---------- 영역 B: 사용자·동의 ----------
CREATE TABLE IF NOT EXISTS app_user (
  user_id    INTEGER PRIMARY KEY,
  role       VARCHAR(10) NOT NULL CHECK (role IN ('청년','전문가','운영자','제휴사')),
  email_enc  VARCHAR(400) NOT NULL          -- 암호문 저장(D6)
);

CREATE TABLE IF NOT EXISTS user_profile (
  profile_id      INTEGER PRIMARY KEY,
  user_id         INTEGER NOT NULL UNIQUE REFERENCES app_user(user_id),
  age             INTEGER CHECK (age >= 0),
  residence       VARCHAR(100),
  household_size  INTEGER CHECK (household_size >= 1),
  employment_type VARCHAR(20) CHECK (employment_type IN ('재직','구직','학생','기타')),
  -- BR-USR-01 / UC3 기본4: 매칭 가능 여부는 유도(생성 컬럼), 중복 저장 금지(D2·D3)
  matchable_flag  BOOLEAN GENERATED ALWAYS AS (
       age IS NOT NULL AND residence IS NOT NULL
   AND household_size IS NOT NULL AND employment_type IS NOT NULL
  ) STORED,
  updated_at      TIMESTAMP
);

CREATE TABLE IF NOT EXISTS mydata_consent (
  consent_id     INTEGER PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES app_user(user_id),
  consent_status VARCHAR(10) NOT NULL DEFAULT '동의'
    CHECK (consent_status IN ('동의','철회')),
  consented_at   TIMESTAMP,
  valid_until    DATE                          -- 유효기간 상수 원천 부재(§18)
);

CREATE TABLE IF NOT EXISTS mydata_consent_scope (
  scope_id   INTEGER PRIMARY KEY,
  consent_id INTEGER NOT NULL REFERENCES mydata_consent(consent_id),
  scope_item VARCHAR(10) NOT NULL CHECK (scope_item IN ('소득분위','건보료','주거형태')),
  agreed     BOOLEAN NOT NULL DEFAULT FALSE,   -- G3 / BR-MYD-01
  revoked_at TIMESTAMP,
  UNIQUE (consent_id, scope_item)
);

CREATE TABLE IF NOT EXISTS mydata_value (
  mydata_id   INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES app_user(user_id),
  consent_id  INTEGER NOT NULL REFERENCES mydata_consent(consent_id),  -- BR-MYD-01 강결합
  scope_item  VARCHAR(10) NOT NULL CHECK (scope_item IN ('소득분위','건보료','주거형태')),
  value_enc   VARCHAR(400) NOT NULL,           -- 암호문 저장(D6)
  received_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS consent_access_log (
  access_id   INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES app_user(user_id),
  consent_id  INTEGER REFERENCES mydata_consent(consent_id),
  access_type VARCHAR(10) NOT NULL
    CHECK (access_type IN ('동의','전송요구','열람','철회')),  -- BR-MYD-02
  occurred_at TIMESTAMP NOT NULL
);

-- ---------- 영역 C: 매칭·해설 ----------
CREATE TABLE IF NOT EXISTS match_result (
  match_id      INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES app_user(user_id),
  policy_id     INTEGER NOT NULL REFERENCES policy(policy_id),
  ruleset_id    INTEGER NOT NULL REFERENCES eligibility_ruleset(ruleset_id), -- 판정 룰셋 고정
  fit_result    VARCHAR(10) NOT NULL CHECK (fit_result IN ('적합','부적합')),  -- 저장(판정 스냅샷)
  priority_rank INTEGER,                        -- 저장(정렬 스냅샷)
  cond_snapshot VARCHAR(2000),                  -- 매칭 당시 조건 JSON(역추적 증빙)
  screened_at   TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS policy_explanation (
  explanation_id INTEGER PRIMARY KEY,
  policy_id      INTEGER NOT NULL REFERENCES policy(policy_id),
  doc_id         INTEGER NOT NULL REFERENCES announcement_doc(doc_id),
  summary_text   VARCHAR(4000),                 -- UC6 E1 실패 시 NULL
  gen_status     VARCHAR(10) NOT NULL DEFAULT '성공'
    CHECK (gen_status IN ('성공','실패')),
  cached_at      TIMESTAMP,
  -- BR-EXP-01: 요약 성공이면 summary_text 필수
  CHECK (gen_status <> '성공' OR summary_text IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS explanation_checklist_item (
  item_id        INTEGER PRIMARY KEY,
  explanation_id INTEGER NOT NULL REFERENCES policy_explanation(explanation_id),
  seq            INTEGER NOT NULL,
  label          VARCHAR(200) NOT NULL,
  UNIQUE (explanation_id, seq)
);

-- ---------- 영역 D: 일정·알림·마감이력 ----------
CREATE TABLE IF NOT EXISTS deadline_history (
  history_id         INTEGER PRIMARY KEY,
  policy_id          INTEGER NOT NULL REFERENCES policy(policy_id),
  deadline_date      DATE NOT NULL,
  prev_deadline_date DATE,                      -- 변경 전 D-Day 증빙(UC7 E2)
  budget_exhaust_rate NUMERIC(5,2) CHECK (budget_exhaust_rate BETWEEN 0 AND 100),
  change_type        VARCHAR(10) NOT NULL
    CHECK (change_type IN ('신규','조기마감','수정공고','예산소진')),  -- BR-COL-02
  changed_at         TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS calendar_event (
  event_id          INTEGER PRIMARY KEY,
  user_id           INTEGER NOT NULL REFERENCES app_user(user_id),
  match_id          INTEGER NOT NULL REFERENCES match_result(match_id),
  event_type        VARCHAR(10) NOT NULL CHECK (event_type IN ('서류준비','신청마감')),
  event_date        DATE NOT NULL,              -- D-Day 는 저장 안 함, 뷰로 유도(§2-3)
  reg_target        VARCHAR(10) NOT NULL DEFAULT '인앱'
    CHECK (reg_target IN ('외부','인앱')),
  external_provider VARCHAR(10) CHECK (external_provider IN ('Google','Apple')),
  reg_status        VARCHAR(10) NOT NULL DEFAULT '등록'
    CHECK (reg_status IN ('등록','인앱대체','실패'))   -- UC7 E1 폴백
);

CREATE TABLE IF NOT EXISTS notification_schedule (
  noti_id      INTEGER PRIMARY KEY,
  event_id     INTEGER NOT NULL REFERENCES calendar_event(event_id),
  stage        VARCHAR(30) NOT NULL,            -- 단계 간격 상수 원천 부재(§18)
  scheduled_at TIMESTAMP NOT NULL,
  sent_at      TIMESTAMP,
  noti_status  VARCHAR(10) NOT NULL DEFAULT '설정됨'
    CHECK (noti_status IN ('설정됨','발송','취소')),
  change_flag  BOOLEAN NOT NULL DEFAULT FALSE   -- BR-CAL-02 변동 재발송 구분
);

-- ---------- 영역 E: 검수·환류 ----------
CREATE TABLE IF NOT EXISTS review_task (
  review_id   INTEGER PRIMARY KEY,
  match_id    INTEGER REFERENCES match_result(match_id),        -- 정기 표본
  ruleset_id  INTEGER REFERENCES eligibility_ruleset(ruleset_id), -- 미검증 큐(G1)
  sample_type VARCHAR(10) NOT NULL CHECK (sample_type IN ('미검증큐','정기표본')),
  task_status VARCHAR(10) NOT NULL DEFAULT '미검증'
    CHECK (task_status IN ('미검증','검토중','보류','완료')),
  created_at  TIMESTAMP NOT NULL,
  -- 선택 FK 중 최소 1건 필수(다형 대신 선택 FK 2개)
  CHECK (match_id IS NOT NULL OR ruleset_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS review_verdict (
  verdict_id      INTEGER PRIMARY KEY,
  review_id       INTEGER NOT NULL REFERENCES review_task(review_id),
  expert_id       INTEGER NOT NULL REFERENCES app_user(user_id),
  verdict         VARCHAR(10) NOT NULL CHECK (verdict IN ('적합','오매칭','보류')),
  mismatch_reason VARCHAR(500),                 -- BR-REV-01
  decided_at      TIMESTAMP NOT NULL,
  -- BR-REV-01: 오매칭이면 사유 필수
  CHECK (verdict <> '오매칭' OR mismatch_reason IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS correction_rule (
  correction_id      INTEGER PRIMARY KEY,
  verdict_id         INTEGER NOT NULL REFERENCES review_verdict(verdict_id),
  content            VARCHAR(1000) NOT NULL,
  affected_policy_cnt INTEGER NOT NULL DEFAULT 1 CHECK (affected_policy_cnt >= 1),
  approval_status    VARCHAR(10) NOT NULL DEFAULT '대기'
    CHECK (approval_status IN ('대기','승인')),  -- G4
  approved_at        TIMESTAMP
);

-- ---------- 영역 F: 제휴·집계 ----------
CREATE TABLE IF NOT EXISTS partner (
  partner_id   INTEGER PRIMARY KEY,
  partner_type VARCHAR(10) NOT NULL CHECK (partner_type IN ('지자체','금융사')),
  name         VARCHAR(200) NOT NULL
);

CREATE TABLE IF NOT EXISTS partnership_request (
  request_id       INTEGER PRIMARY KEY,
  partner_id       INTEGER NOT NULL REFERENCES partner(partner_id),
  request_type     VARCHAR(10) NOT NULL CHECK (request_type IN ('타겟홍보','중개')),
  target_condition VARCHAR(500),
  received_at      TIMESTAMP NOT NULL
);

-- BR-BIZ-01: 비식별만 — app_user 로의 FK 없음(개인 역참조 구조 차단)
CREATE TABLE IF NOT EXISTS demand_aggregate (
  agg_id          INTEGER PRIMARY KEY,
  request_id      INTEGER NOT NULL REFERENCES partnership_request(request_id),
  region          VARCHAR(40) NOT NULL,
  age_band        VARCHAR(20) NOT NULL,
  employment_type VARCHAR(20) NOT NULL,
  interest_level  VARCHAR(10) CHECK (interest_level IN ('높음','중간','낮음')),
  sample_count    INTEGER NOT NULL CHECK (sample_count >= 0),
  below_threshold BOOLEAN NOT NULL DEFAULT FALSE  -- G5 스냅샷(임계값 원천 부재 §18)
);

CREATE TABLE IF NOT EXISTS campaign (
  campaign_id INTEGER PRIMARY KEY,
  request_id  INTEGER NOT NULL REFERENCES partnership_request(request_id),
  channel     VARCHAR(12) NOT NULL
    CHECK (channel IN ('B2G푸시','B2B추천중개')),  -- BR-BIZ-02 직접판매 배제
  executed_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS performance_metric (
  metric_id         INTEGER PRIMARY KEY,
  campaign_id       INTEGER NOT NULL REFERENCES campaign(campaign_id),
  impression_cnt    INTEGER NOT NULL CHECK (impression_cnt > 0),  -- 분모 0 방지
  response_cnt      INTEGER NOT NULL DEFAULT 0 CHECK (response_cnt >= 0),
  participation_cnt INTEGER NOT NULL DEFAULT 0 CHECK (participation_cnt >= 0),
  -- 반응률·참여율: 단일 구현(생성 컬럼), 집계 시점 분모로 고정(D3·UC9 기본4)
  response_rate      NUMERIC(6,4) GENERATED ALWAYS AS
    (CAST(response_cnt AS NUMERIC) / impression_cnt) STORED,
  participation_rate NUMERIC(6,4) GENERATED ALWAYS AS
    (CAST(participation_cnt AS NUMERIC) / impression_cnt) STORED
);

-- ---------- 영역 G: 공통추적 ----------
CREATE TABLE IF NOT EXISTS gate_event (
  gate_event_id INTEGER PRIMARY KEY,
  gate_code     VARCHAR(4) NOT NULL CHECK (gate_code IN ('G0','G1','G2','G3','G4','G5')),
  subject_type  VARCHAR(20) NOT NULL
    CHECK (subject_type IN ('policy','ruleset','profile','consent','correction','aggregate')),
  subject_id    INTEGER NOT NULL,              -- 다형 참조: FK 불가, 점검 쿼리로 감사
  reason        VARCHAR(500) NOT NULL,
  raised_at     TIMESTAMP NOT NULL,
  released_at   TIMESTAMP,                     -- NULL = 차단 중
  release_actor VARCHAR(30)
);

CREATE TABLE IF NOT EXISTS audit_log (
  audit_id        INTEGER PRIMARY KEY,
  user_id         INTEGER REFERENCES app_user(user_id),
  action          VARCHAR(50) NOT NULL,
  target_type     VARCHAR(30),
  target_id       INTEGER,
  external_export BOOLEAN NOT NULL DEFAULT FALSE,  -- UC9 비식별 반출 감사
  occurred_at     TIMESTAMP NOT NULL
);

-- ============================================================
-- 단일 판정 뷰 (게이트·검증·유도)
-- ============================================================

-- BR-EXT-02 / G1: 검증된 룰셋만 매칭 자동적용 노출 (단일 지점)
CREATE OR REPLACE VIEW v_verified_ruleset AS
SELECT * FROM eligibility_ruleset WHERE verification_status = '검증됨';

-- BR-MAT-02: 매칭 결과에 검증 상태 배지 유도(저장 안 함, 단일 지점)
CREATE OR REPLACE VIEW v_match_with_verification AS
SELECT mr.match_id, mr.user_id, mr.policy_id, mr.fit_result, mr.priority_rank,
       rs.version AS ruleset_version,
       rs.verification_status,
       CASE WHEN rs.verification_status = '검증됨' THEN '검증됨' ELSE '검증 필요' END
         AS badge
FROM match_result mr
JOIN eligibility_ruleset rs ON rs.ruleset_id = mr.ruleset_id;

-- D-Day 유도(단일 지점, CURRENT_DATE 의존이라 저장 금지)
CREATE OR REPLACE VIEW v_calendar_dday AS
SELECT ce.event_id, ce.user_id, ce.match_id, ce.event_type,
       ce.event_date, (ce.event_date - CURRENT_DATE) AS d_day, ce.reg_status
FROM calendar_event ce;

-- 큐 카운터 유도(S0)
CREATE OR REPLACE VIEW v_collection_queue AS
SELECT
  (SELECT COUNT(*) FROM eligibility_ruleset WHERE verification_status = '보류') AS unverified_cnt,
  (SELECT COUNT(*) FROM announcement_doc    WHERE collect_status = '수집실패')  AS failed_cnt;

-- 검수 큐 카운터 유도(S6)
CREATE OR REPLACE VIEW v_review_queue AS
SELECT sample_type, COUNT(*) AS cnt
FROM review_task WHERE task_status <> '완료'
GROUP BY sample_type;

-- 게이트 단일 판정(D4): 활성 차단 = released_at IS NULL
CREATE OR REPLACE VIEW v_open_gate AS
SELECT gate_event_id, gate_code, subject_type, subject_id, reason, release_actor, raised_at
FROM gate_event WHERE released_at IS NULL;

-- 마스킹 뷰(D6): 복호 없이 범위·요약만, 철회분 제외.
-- 참고: 사용자 변수 기반 복호 뷰는 일부 DBMS(MariaDB)에서 생성 불가 사례 →
--       복호 없는 형태로 작성한다.
CREATE OR REPLACE VIEW v_mydata_masked AS
SELECT mv.mydata_id, mv.user_id, mv.scope_item, '***' AS value_masked, mv.received_at
FROM mydata_value mv
JOIN mydata_consent c ON c.consent_id = mv.consent_id
WHERE c.consent_status = '동의';

-- ============================================================
-- 인덱스
-- ============================================================
CREATE INDEX IF NOT EXISTS ix_match_user ON match_result (user_id, screened_at);
CREATE INDEX IF NOT EXISTS ix_ruleset_vstatus ON eligibility_ruleset (verification_status);
CREATE INDEX IF NOT EXISTS ix_deadline_policy ON deadline_history (policy_id, changed_at);
CREATE INDEX IF NOT EXISTS ix_noti_sched ON notification_schedule (scheduled_at, noti_status);
CREATE INDEX IF NOT EXISTS ix_gate_open ON gate_event (gate_code, released_at);

-- ============================================================
-- 다형 참조 주기 점검 (gate_event 고아 참조 감사: §15-3)
-- ruleset 대상 예시 — 결과 0건이어야 정상
-- ============================================================
-- SELECT g.* FROM gate_event g
--  WHERE g.subject_type='ruleset'
--    AND NOT EXISTS (SELECT 1 FROM eligibility_ruleset r WHERE r.ruleset_id = g.subject_id);

-- ============================================================
-- 위반 거부 확인 테스트 (검증 3종 ③) — 각 구문은 '거부'되어야 정상
-- ============================================================
-- (BR-EXT-01) 허용 외 rule_type → CHECK 거부
--   INSERT INTO eligibility_rule(rule_id,ruleset_id,rule_type) VALUES (9001,1,'학력');
-- (BR-BIZ-02) 직접판매 채널 → CHECK 거부
--   INSERT INTO campaign(campaign_id,request_id,channel) VALUES (9002,1,'직접판매');
-- (BR-REV-01) 오매칭인데 사유 없음 → CHECK 거부
--   INSERT INTO review_verdict(verdict_id,review_id,expert_id,verdict,decided_at)
--     VALUES (9003,1,1,'오매칭',CURRENT_TIMESTAMP);
-- (분모 0) impression_cnt=0 → CHECK 거부
--   INSERT INTO performance_metric(metric_id,campaign_id,impression_cnt) VALUES (9004,1,0);
-- (review_task 선택 FK 둘 다 NULL) → CHECK 거부
--   INSERT INTO review_task(review_id,sample_type,task_status,created_at)
--     VALUES (9005,'정기표본','미검증',CURRENT_TIMESTAMP);
--
-- 트리거로 강제하는 규칙(CHECK 로 표현 불가 — 다중 행/시점 의존):
--   BR-MYD-01: mydata_value INSERT 전, 해당 consent_scope.agreed=TRUE 확인(아니면 거부)
--   BR-CAL-02: deadline_history INSERT 시 해당 정책 일정의 D-Day·알림 change_flag 갱신
--   G1 해제: review_verdict.verdict='적합' 시 eligibility_ruleset.verification_status='검증됨'
--   → DBMS별 트리거 문법 상이로 본 파일은 선언만, 구현은 L2(애플리케이션/트리거)에서 확정(§18)