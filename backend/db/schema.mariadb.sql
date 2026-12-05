-- ============================================================
-- 청년정책매칭플랫폼 — MariaDB 스키마 (design/ypm_ddl.sql 변환본)
-- T008: PostgreSQL 전용 구문 변환
--   · INTEGER PRIMARY KEY → INT AUTO_INCREMENT
--   · 부분 UNIQUE 인덱스(is_current) → 생성 컬럼 current_key + UNIQUE
--   · (date - CURRENT_DATE) → DATEDIFF()
--   · 트리거 3종(BR-MYD-01, BR-CAL-02, G1 해제)은 서비스 로직으로 이관
--     (m04-mydata/service, m07-calendar/service, m08-review/service)
-- T009: 설계 검토 보강(F-02~F-14) 반영 · RBAC 테이블 추가
-- 멱등: CREATE TABLE IF NOT EXISTS / CREATE OR REPLACE VIEW
-- ============================================================
SET NAMES utf8mb4;

-- ---------- RBAC ----------
CREATE TABLE IF NOT EXISTS rbac_role (
  role_code   VARCHAR(10) PRIMARY KEY,
  name        VARCHAR(40) NOT NULL,
  description VARCHAR(300),
  is_admin    BOOLEAN NOT NULL DEFAULT FALSE,
  is_system   BOOLEAN NOT NULL DEFAULT TRUE,
  CHECK (role_code IN ('청년','전문가','운영자','제휴사'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS rbac_permission (
  perm_code   VARCHAR(40) PRIMARY KEY,
  name        VARCHAR(80) NOT NULL,
  category    VARCHAR(30) NOT NULL,
  description VARCHAR(300)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS rbac_role_permission (
  role_code  VARCHAR(10) NOT NULL,
  perm_code  VARCHAR(40) NOT NULL,
  granted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (role_code, perm_code),
  FOREIGN KEY (role_code) REFERENCES rbac_role(role_code),
  FOREIGN KEY (perm_code) REFERENCES rbac_permission(perm_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 영역 A: 수집·정형화 ----------
CREATE TABLE IF NOT EXISTS data_source (
  source_id    INT AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(100) NOT NULL,
  source_type  VARCHAR(30)  NOT NULL CHECK (source_type IN ('온통청년','보조금24','공공데이터포털')),
  base_url     VARCHAR(300),
  source_state VARCHAR(10) NOT NULL DEFAULT '정상' CHECK (source_state IN ('정상','지연','실패')),
  last_run_at  DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS policy (
  policy_id        INT AUTO_INCREMENT PRIMARY KEY,
  source_id        INT NOT NULL,
  external_code    VARCHAR(60) NOT NULL,
  title            VARCHAR(300) NOT NULL,
  agency           VARCHAR(100),
  region           VARCHAR(40),
  category         VARCHAR(20) CHECK (category IN ('주거','일자리','금융','교육','복지','문화')),
  benefit_summary  VARCHAR(300),
  apply_url        VARCHAR(500),
  policy_status    VARCHAR(20) NOT NULL DEFAULT '수집' CHECK (policy_status IN ('수집','정형','반영')),
  current_deadline DATE,                                    -- F-11 단일 마감 기준
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (source_id, external_code),
  FOREIGN KEY (source_id) REFERENCES data_source(source_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS announcement_doc (
  doc_id         INT AUTO_INCREMENT PRIMARY KEY,
  policy_id      INT NOT NULL,
  file_type      VARCHAR(10) NOT NULL CHECK (file_type IN ('HWP','PDF')),
  raw_uri        VARCHAR(500) NOT NULL,
  raw_text       TEXT,
  revision_no    INT NOT NULL DEFAULT 1,
  collect_status VARCHAR(20) NOT NULL DEFAULT '수집중' CHECK (collect_status IN ('수집중','수집완료','수집실패')),
  collected_at   DATETIME,
  FOREIGN KEY (policy_id) REFERENCES policy(policy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS eligibility_ruleset (
  ruleset_id          INT AUTO_INCREMENT PRIMARY KEY,
  policy_id           INT NOT NULL,
  doc_id              INT NOT NULL,
  version             INT NOT NULL DEFAULT 1,
  verification_status VARCHAR(10) NOT NULL DEFAULT '보류' CHECK (verification_status IN ('검증됨','검증필요','보류')),
  confidence_score    DECIMAL(4,3) CHECK (confidence_score BETWEEN 0 AND 1),
  deadline_date       DATE,
  queued_at           DATETIME,
  is_current          BOOLEAN NOT NULL DEFAULT TRUE,
  current_key         INT AS (IF(is_current, policy_id, NULL)) STORED,  -- 부분 UNIQUE 대체
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (policy_id, version),
  UNIQUE KEY ux_ruleset_current (current_key),
  FOREIGN KEY (policy_id) REFERENCES policy(policy_id),
  FOREIGN KEY (doc_id) REFERENCES announcement_doc(doc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS eligibility_rule (
  rule_id        INT AUTO_INCREMENT PRIMARY KEY,
  ruleset_id     INT NOT NULL,
  rule_type      VARCHAR(10) NOT NULL CHECK (rule_type IN ('나이','소득','거주','가구원수','고용형태','주거형태')), -- F-02
  comparator     VARCHAR(10) CHECK (comparator IN ('>=','<=','=','IN')),
  threshold_num  DECIMAL(14,2),
  threshold_text VARCHAR(200),
  evidence_text  VARCHAR(500),
  FOREIGN KEY (ruleset_id) REFERENCES eligibility_ruleset(ruleset_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 영역 F(선행): 제휴 ----------
CREATE TABLE IF NOT EXISTS partner (
  partner_id   INT AUTO_INCREMENT PRIMARY KEY,
  partner_type VARCHAR(10) NOT NULL CHECK (partner_type IN ('지자체','금융사')),
  name         VARCHAR(200) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 영역 B: 사용자·동의 ----------
CREATE TABLE IF NOT EXISTS app_user (
  user_id       INT AUTO_INCREMENT PRIMARY KEY,
  role          VARCHAR(10) NOT NULL,
  login_id      VARCHAR(60) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,                       -- F-14
  display_name  VARCHAR(60) NOT NULL,
  email_enc     VARCHAR(400) NOT NULL,                       -- 암호문(D6)
  email_hash    CHAR(64) NOT NULL UNIQUE,                    -- F-14 조회용 해시
  partner_id    INT,                                         -- F-06
  promo_consent BOOLEAN NOT NULL DEFAULT FALSE,              -- F-05 제휴 수신 동의
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at DATETIME,
  FOREIGN KEY (role) REFERENCES rbac_role(role_code),
  FOREIGN KEY (partner_id) REFERENCES partner(partner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_profile (
  profile_id      INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL UNIQUE,
  birth_ym        CHAR(7),                                   -- F-06 'YYYY-MM'
  age             INT CHECK (age >= 0),
  residence       VARCHAR(100),
  household_size  INT CHECK (household_size >= 1),
  employment_type VARCHAR(20) CHECK (employment_type IN ('재직','구직','학생','기타')),
  matchable_flag  BOOLEAN AS (age IS NOT NULL AND residence IS NOT NULL AND household_size IS NOT NULL AND employment_type IS NOT NULL) STORED,
  updated_at      DATETIME,
  FOREIGN KEY (user_id) REFERENCES app_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mydata_consent (
  consent_id     INT AUTO_INCREMENT PRIMARY KEY,
  user_id        INT NOT NULL,
  consent_status VARCHAR(10) NOT NULL DEFAULT '동의' CHECK (consent_status IN ('동의','철회')),
  consented_at   DATETIME,
  valid_until    DATE,
  FOREIGN KEY (user_id) REFERENCES app_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mydata_consent_scope (
  scope_id   INT AUTO_INCREMENT PRIMARY KEY,
  consent_id INT NOT NULL,
  scope_item VARCHAR(10) NOT NULL CHECK (scope_item IN ('소득분위','건보료','주거형태')),
  agreed     BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_at DATETIME,
  UNIQUE (consent_id, scope_item),
  FOREIGN KEY (consent_id) REFERENCES mydata_consent(consent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- R2-12 연소득 직접 입력: 마이데이터 사업자 연동 없이 본인이 입력한 가구 연소득(원, 암호화).
-- 소득분위는 저장하지 않고, 사용할 때마다 기준 중위소득과 프로필 가구원 수로 다시 계산한다.
CREATE TABLE IF NOT EXISTS self_income (
  user_id           INT PRIMARY KEY,
  annual_income_enc VARCHAR(400) NOT NULL,
  entered_at        DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES app_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mydata_value (
  mydata_id   INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  consent_id  INT NOT NULL,
  scope_item  VARCHAR(10) NOT NULL CHECK (scope_item IN ('소득분위','건보료','주거형태')),
  value_enc   VARCHAR(400) NOT NULL,
  value_band  VARCHAR(40),                                   -- 마스킹 범위 표기(C7)
  received_at DATETIME,
  UNIQUE (user_id, scope_item),
  FOREIGN KEY (user_id) REFERENCES app_user(user_id),
  FOREIGN KEY (consent_id) REFERENCES mydata_consent(consent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- R2-13 값 출처: 마이데이터 사업자 수신 / 연소득 직접 입력으로 계산해 연동
ALTER TABLE mydata_value ADD COLUMN IF NOT EXISTS value_source VARCHAR(10) NOT NULL DEFAULT '마이데이터';

CREATE TABLE IF NOT EXISTS consent_access_log (
  access_id   INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  consent_id  INT,
  access_type VARCHAR(10) NOT NULL CHECK (access_type IN ('동의','전송요구','열람','철회')),
  scope_item  VARCHAR(40),
  occurred_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES app_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 영역 C: 매칭·해설 ----------
CREATE TABLE IF NOT EXISTS match_result (
  match_id           INT AUTO_INCREMENT PRIMARY KEY,
  user_id            INT NOT NULL,
  policy_id          INT NOT NULL,
  ruleset_id         INT NOT NULL,
  fit_result         VARCHAR(10) NOT NULL CHECK (fit_result IN ('적합','부적합','조건미확인')), -- F-03
  priority_rank      INT,
  cond_snapshot      VARCHAR(2000),                          -- 비민감 조건 JSON
  sensitive_snapshot VARCHAR(1000),                          -- F-04 민감 항목 분리(철회 시 파기)
  unmet_conditions   VARCHAR(500),
  is_latest          BOOLEAN NOT NULL DEFAULT TRUE,
  screened_at        DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES app_user(user_id),
  FOREIGN KEY (policy_id) REFERENCES policy(policy_id),
  FOREIGN KEY (ruleset_id) REFERENCES eligibility_ruleset(ruleset_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS policy_explanation (
  explanation_id INT AUTO_INCREMENT PRIMARY KEY,
  policy_id      INT NOT NULL,
  doc_id         INT NOT NULL,
  summary_text   VARCHAR(4000),
  gen_status     VARCHAR(10) NOT NULL DEFAULT '성공' CHECK (gen_status IN ('성공','실패')),
  cached_at      DATETIME,
  UNIQUE (doc_id),
  CHECK (gen_status <> '성공' OR summary_text IS NOT NULL),
  FOREIGN KEY (policy_id) REFERENCES policy(policy_id),
  FOREIGN KEY (doc_id) REFERENCES announcement_doc(doc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS explanation_checklist_item (
  item_id        INT AUTO_INCREMENT PRIMARY KEY,
  explanation_id INT NOT NULL,
  seq            INT NOT NULL,
  label          VARCHAR(200) NOT NULL,
  UNIQUE (explanation_id, seq),
  FOREIGN KEY (explanation_id) REFERENCES policy_explanation(explanation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 영역 D: 일정·알림·마감이력 ----------
CREATE TABLE IF NOT EXISTS deadline_history (
  history_id          INT AUTO_INCREMENT PRIMARY KEY,
  policy_id           INT NOT NULL,
  deadline_date       DATE NOT NULL,
  prev_deadline_date  DATE,
  budget_exhaust_rate DECIMAL(5,2) CHECK (budget_exhaust_rate BETWEEN 0 AND 100),
  change_type         VARCHAR(10) NOT NULL CHECK (change_type IN ('신규','조기마감','수정공고','예산소진')),
  changed_at          DATETIME NOT NULL,
  FOREIGN KEY (policy_id) REFERENCES policy(policy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS calendar_event (
  event_id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id           INT NOT NULL,
  match_id          INT NOT NULL,
  policy_id         INT NOT NULL,
  event_type        VARCHAR(10) NOT NULL CHECK (event_type IN ('서류준비','신청마감')),
  event_date        DATE NOT NULL,
  prev_event_date   DATE,                                    -- 변동 전후 표시
  reg_target        VARCHAR(10) NOT NULL DEFAULT '인앱' CHECK (reg_target IN ('외부','인앱')),
  external_provider VARCHAR(10) CHECK (external_provider IN ('Google','Apple')),
  reg_status        VARCHAR(10) NOT NULL DEFAULT '등록' CHECK (reg_status IN ('등록','인앱대체','실패','취소')),
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES app_user(user_id),
  FOREIGN KEY (match_id) REFERENCES match_result(match_id),
  FOREIGN KEY (policy_id) REFERENCES policy(policy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notification_schedule (
  noti_id      INT AUTO_INCREMENT PRIMARY KEY,
  event_id     INT NOT NULL,
  stage        VARCHAR(30) NOT NULL,
  scheduled_at DATETIME NOT NULL,
  sent_at      DATETIME,
  noti_status  VARCHAR(10) NOT NULL DEFAULT '설정됨' CHECK (noti_status IN ('설정됨','발송','취소')),
  change_flag  BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (event_id) REFERENCES calendar_event(event_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_notice (                     -- F-13 일정과 독립된 통지
  notice_id   INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  notice_type VARCHAR(20) NOT NULL CHECK (notice_type IN ('재스크리닝','마감변동','알림','검증완료','시스템')),
  title       VARCHAR(200) NOT NULL,
  body        VARCHAR(1000),
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES app_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 영역 E: 검수·환류 ----------
CREATE TABLE IF NOT EXISTS review_task (
  review_id   INT AUTO_INCREMENT PRIMARY KEY,
  match_id    INT,
  ruleset_id  INT,
  sample_type VARCHAR(10) NOT NULL CHECK (sample_type IN ('미검증큐','정기표본')),
  task_status VARCHAR(10) NOT NULL DEFAULT '미검증' CHECK (task_status IN ('미검증','검토중','보류','완료')),
  requested   BOOLEAN NOT NULL DEFAULT FALSE,                -- «검수 요청 보내기»
  created_at  DATETIME NOT NULL,
  CHECK (match_id IS NOT NULL OR ruleset_id IS NOT NULL),
  FOREIGN KEY (match_id) REFERENCES match_result(match_id),
  FOREIGN KEY (ruleset_id) REFERENCES eligibility_ruleset(ruleset_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS review_verdict (
  verdict_id      INT AUTO_INCREMENT PRIMARY KEY,
  review_id       INT NOT NULL,
  expert_id       INT NOT NULL,
  verdict         VARCHAR(10) NOT NULL CHECK (verdict IN ('적합','오매칭','보류')),
  mismatch_reason VARCHAR(500),
  decided_at      DATETIME NOT NULL,
  CHECK (verdict <> '오매칭' OR mismatch_reason IS NOT NULL),
  FOREIGN KEY (review_id) REFERENCES review_task(review_id),
  FOREIGN KEY (expert_id) REFERENCES app_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS correction_rule (
  correction_id       INT AUTO_INCREMENT PRIMARY KEY,
  verdict_id          INT NOT NULL,
  policy_id           INT,                                   -- F-12
  rule_type           VARCHAR(10),
  comparator          VARCHAR(10),
  threshold_num       DECIMAL(14,2),
  threshold_text      VARCHAR(200),
  content             VARCHAR(1000) NOT NULL,
  affected_policy_cnt INT NOT NULL DEFAULT 1 CHECK (affected_policy_cnt >= 1),
  affected_policies   VARCHAR(1000),
  approval_status     VARCHAR(10) NOT NULL DEFAULT '대기' CHECK (approval_status IN ('대기','승인')),
  approved_at         DATETIME,
  FOREIGN KEY (verdict_id) REFERENCES review_verdict(verdict_id),
  FOREIGN KEY (policy_id) REFERENCES policy(policy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 영역 F: 제휴·집계 ----------
CREATE TABLE IF NOT EXISTS partnership_request (
  request_id       INT AUTO_INCREMENT PRIMARY KEY,
  partner_id       INT NOT NULL,
  request_type     VARCHAR(10) NOT NULL CHECK (request_type IN ('타겟홍보','중개')),
  target_condition VARCHAR(500),
  received_at      DATETIME NOT NULL,
  FOREIGN KEY (partner_id) REFERENCES partner(partner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demand_aggregate (                 -- app_user FK 없음(BR-BIZ-01)
  agg_id          INT AUTO_INCREMENT PRIMARY KEY,
  request_id      INT NOT NULL,
  region          VARCHAR(40) NOT NULL,
  age_band        VARCHAR(20) NOT NULL,
  employment_type VARCHAR(20) NOT NULL,
  interest_level  VARCHAR(10) CHECK (interest_level IN ('높음','중간','낮음')),
  sample_count    INT NOT NULL CHECK (sample_count >= 0),
  below_threshold BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (request_id) REFERENCES partnership_request(request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS campaign (
  campaign_id INT AUTO_INCREMENT PRIMARY KEY,
  request_id  INT NOT NULL,
  channel     VARCHAR(12) NOT NULL CHECK (channel IN ('B2G푸시','B2B추천중개')),
  title       VARCHAR(200),
  executed_at DATETIME,
  FOREIGN KEY (request_id) REFERENCES partnership_request(request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS performance_metric (
  metric_id          INT AUTO_INCREMENT PRIMARY KEY,
  campaign_id        INT NOT NULL,
  impression_cnt     INT NOT NULL CHECK (impression_cnt > 0),
  response_cnt       INT NOT NULL DEFAULT 0 CHECK (response_cnt >= 0),
  participation_cnt  INT NOT NULL DEFAULT 0 CHECK (participation_cnt >= 0),
  response_rate      DECIMAL(6,4) AS (response_cnt / impression_cnt) STORED,
  participation_rate DECIMAL(6,4) AS (participation_cnt / impression_cnt) STORED,
  FOREIGN KEY (campaign_id) REFERENCES campaign(campaign_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_activity (                    -- F-10 비식별 활동 기록
  activity_id     INT AUTO_INCREMENT PRIMARY KEY,
  region          VARCHAR(40) NOT NULL,
  age_band        VARCHAR(20) NOT NULL,
  employment_type VARCHAR(20) NOT NULL,
  policy_id       INT,
  action          VARCHAR(20) NOT NULL CHECK (action IN ('조회','해설','일정등록','캠페인반응','캠페인참여')),
  occurred_at     DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 영역 G: 공통추적 ----------
CREATE TABLE IF NOT EXISTS collection_run (                   -- F-08
  run_id       INT AUTO_INCREMENT PRIMARY KEY,
  source_id    INT,
  started_at   DATETIME NOT NULL,
  finished_at  DATETIME,
  run_status   VARCHAR(10) NOT NULL CHECK (run_status IN ('진행중','성공','변동없음','실패','연기')),
  new_cnt      INT NOT NULL DEFAULT 0,
  changed_cnt  INT NOT NULL DEFAULT 0,
  failed_cnt   INT NOT NULL DEFAULT 0,
  log_text     VARCHAR(2000),
  FOREIGN KEY (source_id) REFERENCES data_source(source_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gate_event (
  gate_event_id INT AUTO_INCREMENT PRIMARY KEY,
  gate_code     VARCHAR(4) NOT NULL CHECK (gate_code IN ('G0','G1','G2','G3','G4','G5')),
  subject_type  VARCHAR(20) NOT NULL CHECK (subject_type IN ('policy','ruleset','profile','consent','correction','aggregate','source')), -- F-09
  subject_id    INT NOT NULL,
  reason        VARCHAR(500) NOT NULL,
  raised_at     DATETIME NOT NULL,
  released_at   DATETIME,
  release_actor VARCHAR(30)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_log (
  audit_id        INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT,
  action          VARCHAR(50) NOT NULL,
  target_type     VARCHAR(30),
  target_id       INT,
  detail          VARCHAR(500),
  external_export BOOLEAN NOT NULL DEFAULT FALSE,
  occurred_at     DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES app_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 운영 설정 (T110, plan D-08) ----------
-- 기본값은 backend/src/common/constants.ts. 이 테이블에는 운영자가 바꾼 값만 저장(JSON 텍스트). 쓰기 소유: admin
CREATE TABLE IF NOT EXISTS app_setting (
  setting_key   VARCHAR(40) PRIMARY KEY,
  setting_value VARCHAR(500) NOT NULL,
  updated_at    DATETIME NOT NULL,
  updated_by    INT,
  FOREIGN KEY (updated_by) REFERENCES app_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 뷰 7종 (T010)
-- ============================================================
CREATE OR REPLACE VIEW v_verified_ruleset AS
SELECT * FROM eligibility_ruleset WHERE verification_status = '검증됨' AND is_current = TRUE;

-- F-01 / FR-021: 검증됨 · 검증 필요 · 보류(사용자 비노출) 3상태
CREATE OR REPLACE VIEW v_match_with_verification AS
SELECT mr.match_id, mr.user_id, mr.policy_id, mr.ruleset_id, mr.fit_result, mr.priority_rank,
       mr.unmet_conditions, mr.screened_at,
       rs.version AS ruleset_version, rs.verification_status,
       CASE rs.verification_status WHEN '검증됨' THEN '검증됨' WHEN '검증필요' THEN '검증 필요' ELSE '보류' END AS badge
FROM match_result mr
JOIN eligibility_ruleset rs ON rs.ruleset_id = mr.ruleset_id
WHERE mr.is_latest = TRUE;

CREATE OR REPLACE VIEW v_calendar_dday AS
SELECT ce.event_id, ce.user_id, ce.match_id, ce.policy_id, ce.event_type, ce.event_date, ce.prev_event_date,
       DATEDIFF(ce.event_date, CURDATE()) AS d_day, ce.reg_status, ce.reg_target, ce.external_provider
FROM calendar_event ce WHERE ce.reg_status <> '취소';

CREATE OR REPLACE VIEW v_collection_queue AS
SELECT
  (SELECT COUNT(*) FROM eligibility_ruleset WHERE verification_status <> '검증됨' AND is_current = TRUE) AS unverified_cnt,
  (SELECT COUNT(*) FROM eligibility_ruleset WHERE verification_status = '보류' AND is_current = TRUE) AS hold_cnt,
  (SELECT COUNT(*) FROM announcement_doc WHERE collect_status = '수집실패') AS failed_cnt;

CREATE OR REPLACE VIEW v_review_queue AS
SELECT sample_type, COUNT(*) AS cnt FROM review_task WHERE task_status <> '완료' GROUP BY sample_type;

CREATE OR REPLACE VIEW v_open_gate AS
SELECT gate_event_id, gate_code, subject_type, subject_id, reason, release_actor, raised_at
FROM gate_event WHERE released_at IS NULL;

-- F-04: 항목별 철회·유효기간 반영, 복호 없이 범위만
CREATE OR REPLACE VIEW v_mydata_masked AS
SELECT mv.mydata_id, mv.user_id, mv.scope_item, COALESCE(mv.value_band,'***') AS value_masked, mv.received_at, mv.value_source
FROM mydata_value mv
JOIN mydata_consent c ON c.consent_id = mv.consent_id
JOIN mydata_consent_scope s ON s.consent_id = c.consent_id AND s.scope_item = mv.scope_item
WHERE c.consent_status = '동의' AND s.agreed = TRUE AND s.revoked_at IS NULL
  AND (c.valid_until IS NULL OR c.valid_until >= CURDATE());

-- ============================================================
-- 인덱스 (이름 충돌 시 무시: apply.ts가 ER_DUP_KEYNAME을 건너뜀)
-- ============================================================
CREATE INDEX IF NOT EXISTS ix_match_user ON match_result (user_id, screened_at);
CREATE INDEX IF NOT EXISTS ix_ruleset_vstatus ON eligibility_ruleset (verification_status);
CREATE INDEX IF NOT EXISTS ix_deadline_policy ON deadline_history (policy_id, changed_at);
CREATE INDEX IF NOT EXISTS ix_noti_sched ON notification_schedule (scheduled_at, noti_status);
CREATE INDEX IF NOT EXISTS ix_gate_open ON gate_event (gate_code, released_at);
CREATE INDEX IF NOT EXISTS ix_activity ON user_activity (region, age_band, employment_type);
