# Tasks: 청년정책매칭플랫폼

**Input**: `specs/001-youth-policy-matching/spec.md`, `design-review.md`, `design/` (UC_00~09, SD_01~05, `ypm_ddl.sql`, UC_01 화면설계), `Intent-Plan.md`(기술 스택·DB 접속), `Intent-Tasks.md`(사용할 스킬)
**Branch**: `001-youth-policy-matching`
**Tests**: spec에 테스트·TDD 요청이 없어 **테스트 작업은 생성하지 않았다.** 각 단계의 "Independent Test"는 수동·스크립트 검증 기준이다.

> ⚠️ **plan.md 없음**: `/speckit.plan`이 아직 실행되지 않았다. 기술 스택과 구조는 `Intent-Plan.md`와 SD_04 모듈 설계에서 가져왔다. 자세한 데이터·계약 설계가 필요하면 plan을 먼저 실행하고 이 파일을 다시 생성한다.
> ⚠️ **DB 비밀번호는 코드·문서에 쓰지 않는다.** `backend/.env`(gitignore)에만 둔다. (`Intent-Plan.md`에 평문이 있으므로 별도 조치 권장)

## 기술 스택 (Intent-Plan.md)

- **Frontend**: Vue 3.4+ (Composition API) · TypeScript 5 · Vite 5 · Pinia 2 — 스타일은 `design/SD_05_스타일가이드_청년정책매칭플랫폼.html` 준수 (FR-047)
- **Backend**: Node.js 20 · Express 4 · TypeScript 5 · mysql2 3 (SQL 직접 작성)
- **DB**: MariaDB (`ypm_ddl.sql`은 PostgreSQL 구문 → 변환 필요, F-17)
- **배포**: Docker · Nginx · GitLab CI/CD

## 구조 (SD_04 모듈 M00~M09)

```text
backend/src/
├── app.ts, server.ts
├── config/        (env, db pool)
├── middleware/    (auth, role guard, error)
├── common/        (crypto, dday, 상수)
├── modules/
│   ├── m00-trace/   m01-collect/   m02-extract/   m03-profile/   m04-mydata/
│   ├── m05-screening/  m06-explain/  m07-calendar/  m08-review/  m09-partner/
│   (각 모듈: routes.ts · service.ts · repo.ts, 자기 소유 테이블에만 쓰기)
└── jobs/          (스케줄러)
backend/db/        (schema.mariadb.sql, migrations/, seed/)
frontend/src/
├── api/  stores/  router/  components/  views/  styles/
```

**설계 불변식 (SD_04)**: 테이블 쓰기는 소유 모듈만 · `gate_event`·`audit_log`는 M00 서비스로만 기록 · M00은 다른 모듈을 호출하지 않음 · M08→M05/M02는 비동기 이벤트.

## 표기

`[P]` 병렬 가능(다른 파일·의존 없음) · `[USn]` 소속 사용자 스토리 · 스킬: `/frontend-design`, `/api-development`, `/authentication`, `/responsive-layout`, `/animation-ux` (Intent-Tasks.md)

---

## Phase 1: Setup (공통 환경)

- [X] T001 루트에 `backend/`, `frontend/`, `backend/db/` 디렉터리와 `.gitignore`(`.env`, `node_modules`, `dist`) 갱신
- [X] T002 `backend/package.json`·`tsconfig.json` 생성 및 express, mysql2, typescript, tsx, zod, bcrypt, jsonwebtoken, node-cron, dotenv 설치 in `backend/`
- [X] T003 [P] `frontend/` Vite + Vue 3 + TypeScript 프로젝트 생성, vue-router·pinia 설치 in `frontend/`
- [X] T004 [P] `backend/.env.example` 작성(DB_HOST·PORT·USER·PASSWORD·NAME, JWT_SECRET, ENCRYPTION_KEY, 자리표시자만) 및 `backend/src/config/env.ts`에서 zod로 검증
- [X] T005 [P] ESLint·Prettier 설정 in `backend/`, `frontend/`
- [X] T006 [P] `Dockerfile`(backend, frontend), `docker-compose.yml`(개발용), `nginx.conf` 초안 작성
- [X] T007 [P] `.gitlab-ci.yml` 작성(lint·build·docker image 단계)

---

## Phase 2: Foundational (모든 스토리의 선행 조건)

**⚠️ 이 단계가 끝나기 전에는 어떤 스토리도 시작할 수 없다.**

### 데이터베이스

- [X] T008 `design/ypm_ddl.sql`을 MariaDB 문법으로 변환해 `backend/db/schema.mariadb.sql` 작성 (PostgreSQL 전용 구문 제거, 트리거 3종은 구현 또는 서비스 로직으로 이관 — F-17)
- [X] T009 `schema.mariadb.sql`에 설계 검토 보강 반영: ① `eligibility_rule.rule_type`에 고용형태·가구원수·주거형태 추가(F-02) ② `match_result.fit_result`에 '조건 미확인' 추가(F-03) ③ `cond_snapshot` 민감 항목 분리·파기 가능 구조(F-04) ④ `collection_run` 수집 실행 기록 테이블(F-08) ⑤ `gate_event` 대상 유형에 '출처' 추가(F-09) ⑥ `user_activity` 비식별 활동 기록(F-10) ⑦ `policy.current_deadline` 단일 마감 기준(F-11) ⑧ `correction_rule`에 대상 정책·규칙 연결(F-12) ⑨ `app_user`에 자격 증명·이메일 해시·`partner_id`, `user_profile`에 출생연월(F-14·F-06) ⑩ 제휴 수신 동의(F-05)
- [X] T010 `backend/db/schema.mariadb.sql`에 뷰 7개 변환(`v_verified_ruleset`, `v_match_with_verification`, `v_calendar_dday`, `v_collection_queue`, `v_review_queue`, `v_open_gate`, `v_mydata_masked`) — `v_mydata_masked`는 항목별 철회·유효기간 반영(F-04), `v_match_with_verification`은 FR-021 3상태 반영(F-01)
- [X] T011 [P] `backend/db/apply.ts` 스키마 적용 스크립트(멱등) 작성 후 개발 DB에 적용 확인
- [X] T012 [P] `backend/db/seed/` 기준 데이터 시드 작성: `data_source`(온통청년·보조금24·공공데이터포털), `partner`, 운영자·전문가 계정

### 백엔드 공통

- [X] T013 `backend/src/config/db.ts` mysql2 풀(Promise) 및 트랜잭션 헬퍼 작성
- [X] T014 [P] `backend/src/common/crypto.ts` AES-GCM 암·복호화, 이메일 해시 함수 작성 (FR-017)
- [X] T015 [P] `backend/src/common/dday.ts` 조회 시점 기준 D-Day 계산 (FR-031)
- [X] T016 [P] `backend/src/middleware/error.ts` 공통 오류 응답 형식, `backend/src/app.ts`·`server.ts` Express 골격
- [X] T017 `backend/src/modules/m00-trace/` 게이트·감사 서비스 구현: `recordGate(code, subject, reason)`, `clearGate(code, actor)`, `audit(action, actor, target)`, `GET /gates`, `GET /trace/:type/:id` — 다른 모듈 호출 금지 (FR-041·FR-046)
- [X] T018 [P] 이벤트 버스 `backend/src/common/events.ts` (M08→M05/M02 비동기 트리거용 인메모리 EventEmitter)

### 인증·역할 (FR-001~003)

- [X] T019 `/authentication` 가입·로그인·로그아웃 API 및 JWT 발급 in `backend/src/modules/m03-profile/auth.routes.ts`
- [X] T020 `backend/src/middleware/auth.ts` JWT 검증 및 역할 가드(청년·행정 전문가·운영자·제휴사) — 운영자 화면 API는 운영자만 허용 (FR-003)

### 프론트엔드 공통

- [X] T021 `frontend/src/styles/`에 SD_05 디자인 토큰(색·타이포·간격) 이식 — `/frontend-design`
- [X] T022 [P] `frontend/src/api/client.ts` fetch 래퍼(토큰 부착, 오류 처리)
- [X] T023 [P] `frontend/src/stores/auth.ts` Pinia 인증 스토어
- [X] T024 `frontend/src/router/index.ts` 라우터·역할별 가드, HOME 역할 분기(청년→S1/S3, 운영자→S0, 전문가→S6, 제휴사→S7) (FR-001)
- [X] T025 [P] `frontend/src/components/GateBlock.vue` **C2 게이트 차단 블록**(사유·해제 주체·다음 행동, 사라지지 않음, 토스트 금지) (FR-042~044, SD_02 §3-2)
- [X] T026 [P] `frontend/src/components/VerifyBadge.vue` **C3 검증 상태 배지**(검증됨·검증 필요·보류) (FR-021, SD_02 §3-3)
- [X] T027 [P] `frontend/src/components/ProgressRail.vue` 진행 레일·적체 건수 바 (FR-045, SD_02 §2-3)
- [X] T028 [P] `frontend/src/components/LockedAction.vue` 잠긴 버튼 + 같은 사유 상시 표시, 해제 권한이 타 역할이면 «요청» 버튼 (FR-043)
- [X] T029 `frontend/src/views/LoginView.vue`, `SignupView.vue`, `HomeView.vue`, 공통 레이아웃(모바일 우선/데스크톱 우선 분리) — `/responsive-layout`

**Checkpoint**: DB 적용·로그인·역할 라우팅·게이트 컴포넌트가 동작한다. 스토리 구현 시작 가능.

---

## Phase 3: User Story 1 — 내가 받을 수 있는 혜택 찾기 (P1) 🎯 MVP

**Goal**: 프로필 4항목 입력 → 적합 정책을 우선순위·검증 상태·D-Day와 함께 확인 (UC3·UC5, S1·S3, G2)
**Independent Test**: 자격요건을 시드로 넣은 정책 묶음에 프로필을 저장하고, 결과 목록이 기대 판정과 일치하는지 확인. 가구원 수 누락 시 차단 블록이 남는지 확인.

### 백엔드

- [X] T030 [P] [US1] `backend/src/modules/m03-profile/service.ts` 프로필 검증(연령·거주지·가구원수·고용형태 필수, 형식 검사)·저장·부분 수정, 누락 시 M00으로 G2 기록 (FR-014, UC3 A1)
- [X] T031 [US1] `backend/src/modules/m03-profile/routes.ts` `POST /profiles`, `PATCH /profiles/:id`, `GET /profiles/:id` (T030 의존) — `/api-development`
- [X] T032 [P] [US1] `backend/src/modules/m05-screening/rules.ts` 룰 판별 엔진: 나이·소득·거주·가구원수·고용형태·주거형태 조건 비교, 데이터 없으면 '조건 미확인' 반환 (FR-019, F-02·F-03)
- [X] T033 [US1] `backend/src/modules/m05-screening/service.ts` 스크리닝: 현행 룰셋 중 '보류' 제외, '검증됨'·'검증 필요' 판정, 우선순위 정렬, 0건이면 유사 조건 정책·사유 (FR-020·FR-021) (T032 의존)
- [X] T034 [US1] M05가 판정 시 룰셋 버전·조건을 `match_result`에 고정 저장 (FR-023) in `backend/src/modules/m05-screening/repo.ts`
- [X] T035 [US1] `backend/src/modules/m05-screening/routes.ts` `POST /matches/screen`, `GET /matches`(검증 상태·D-Day·미확인 조건 포함), `GET /matches/:id/evidence`(원천 공고·룰 버전·근거 문장, FR-024) (T033·T034 의존)
- [X] T036 [P] [US1] 개발용 시드: 자격요건이 등록된 정책 10건 이상(검증됨·검증 필요·보류 포함) in `backend/db/seed/policies.sql`

### 프론트엔드

- [X] T037 [P] [US1] `frontend/src/api/profile.ts`, `matches.ts`, `stores/profile.ts`, `stores/matches.ts`
- [X] T038 [US1] `frontend/src/views/ProfileView.vue` **S1** 프로필 폼: 4필수 항목, G2 차단 시 GateBlock + [해당 항목으로 이동] 포커스, 해요체 문구 (SD_02 §5) — `/frontend-design`
- [X] T039 [US1] `frontend/src/views/ScreeningView.vue` **S3** 결과 목록: VerifyBadge, D-Day, 미확인 조건, 근거 펼침, 0건 안내 (SD_02 §7) (T037 의존)
- [X] T040 [P] [US1] `frontend/src/components/PolicyCard.vue`, `EvidencePanel.vue` (화면 전환 없이 원천 공고·버전·근거 표시, FR-024)
- [X] T041 [US1] 진행 레일을 S1·S3에 연결, 모바일 레이아웃 점검 — `/responsive-layout`

**Checkpoint**: US1 단독으로 시드 데이터 기준 end-to-end 동작.

---

## Phase 4: User Story 2 — 공고 자동 수집과 자격요건 정리 (P1)

**Goal**: 공공데이터원에서 공고를 수집하고 AI로 자격요건을 구조화, 신뢰도 미달은 G1로 차단·검수 큐 등록 (UC1·UC2, S0, G0·G1)
**Independent Test**: 모의 공공데이터 응답으로 수집을 실행해 신규·변동·실패 케이스를 만들고, 공고·룰셋·마감 이력·게이트 이력과 S0 대시보드가 기대대로 나오는지 확인.

### 백엔드 — M01 공고수집

- [X] T042 [P] [US2] `backend/src/modules/m01-collect/connectors/` 출처별 커넥터 인터페이스 + 모의 커넥터(온통청년·보조금24·공공데이터포털). 실제 API 키는 env로
- [X] T043 [US2] `backend/src/modules/m01-collect/service.ts` 수집 실행: 충남·대전·세종 우선, 신규·변동 식별, 변동 없으면 실행 기록만, 재시도 후 출처 단위 연기+G0 기록 (FR-004~006) (T042 의존)
- [X] T044 [US2] `deadline_history` 누적(삭제 없음)·`policy.current_deadline` 갱신, 마감 변동 이벤트 발행 (FR-007, FR-031) in `backend/src/modules/m01-collect/service.ts`
- [X] T045 [US2] `collection_run` 실행 기록 저장(KPI·단계·로그) in `backend/src/modules/m01-collect/repo.ts` (F-08)
- [X] T046 [US2] `backend/src/jobs/collect.job.ts` node-cron 스케줄러(주기는 설정값) — 수동 실행 API는 만들지 않는다 (FR-013)
- [X] T047 [US2] `backend/src/modules/m01-collect/routes.ts` `GET /policies`, `GET /collection/dashboard`(운영자 전용: 활성 차단·건수·단계·출처별 상태·지역 분포·급변·최근 공고·이력, FR-012) — `/api-development`

### 백엔드 — M02 자격요건 추출

- [X] T048 [P] [US2] `backend/src/modules/m02-extract/parser.ts` HWP/PDF 텍스트 추출(파싱 실패는 '보류'로 반환)
- [X] T049 [P] [US2] `backend/src/modules/m02-extract/llm.ts` Claude API 호출로 조건(나이·소득·거주·가구원수·고용형태·주거형태·마감·서류)과 근거 문장·신뢰도 추출. `/claude-api` 스킬 참조, 키는 env
- [X] T050 [US2] `backend/src/modules/m02-extract/service.ts` 룰셋 생성: 신뢰도·필수 항목 점검, 상태 결정(검증됨/검증 필요/보류), 미달 시 G1 기록, 판본별 버전·정책당 현행 1개 (FR-008~011, FR-021) (T048·T049 의존)
- [X] T051 [US2] `backend/src/modules/m02-extract/routes.ts` `POST /rulesets/compose`, `GET /rulesets/:id`, 수집 완료 이벤트 구독으로 자동 추출 연결 (T050 의존)

### 프론트엔드 — S0

- [X] T052 [P] [US2] `frontend/src/api/collection.ts`, `stores/collection.ts`
- [X] T053 [US2] `frontend/src/views/ops/CollectionMonitorView.vue` **S0** 운영자 화면: 최상단 활성 차단(없으면 '조치 필요 없음'), KPI, 파이프라인, 출처별 상태, 지역 분포, 급변, 최근 공고, 실행·게이트 이력. 수동 실행·주기 편집·G1 해제 버튼 없음 (FR-012·FR-013, `design/UC_01_정책공고수집및실시간DB반영_화면설계.html` 참조) — `/frontend-design`
- [X] T054 [US2] 운영자 라우트 가드 적용, 비운영자 접근 시 수집 정보 비노출 (FR-003)

**Checkpoint**: US1 + US2로 수집→추출→매칭 전 구간이 실제 데이터로 연결된다.

---

## Phase 5: User Story 3 — 전문가 검수와 판별 규칙 환류 (P1)

**Goal**: 행정 전문가가 미검증 큐·표본을 판정하고 G1 해제·규칙 보정·재스크리닝 (UC8, S6, G1·G4)
**Independent Test**: 미검증 룰셋 1건을 큐에서 '적합' 판정해 '검증됨'이 되고, 오매칭 판정이 규칙 보정 → 영향 정책 확인 → 재스크리닝으로 이어지는지 확인. 타 정책 영향 시 G4로 막히는지 확인.

- [X] T055 [P] [US3] `backend/src/modules/m08-review/queue.ts` 미검증 큐(`v_collection_queue`)·정기 표본 적재 → `review_task` 생성(자동 등록) (FR-032, F-15)
- [X] T056 [US3] `backend/src/modules/m08-review/service.ts` 판정(적합·오매칭·보류) 기록, 오매칭은 사유 필수·피드백 저장 (FR-033)
- [X] T057 [US3] '적합' 판정 시 M02에 `verification_status='검증됨'` 전이 요청(이벤트) 및 G1 해제 M00 기록 (FR-034) in `backend/src/modules/m02-extract/service.ts`·`m08-review/service.ts`
- [X] T058 [US3] 추출 오류 판정 → 수정 또는 재추출 후 재판정 경로 (F-12) in `backend/src/modules/m08-review/service.ts`·`m02-extract/service.ts`
- [X] T059 [US3] 보정 규칙 영향 정책 목록 산출, 타 정책 영향 시 G4 기록·승인 전 반영 차단 (FR-035) in `backend/src/modules/m08-review/correction.ts`
- [X] T060 [US3] M05 재스크리닝 이벤트 구독: 대상 사용자 재판정, 변경·'검증 필요' 해소 결과 통지 생성 (FR-022) in `backend/src/modules/m05-screening/rescreen.ts`
- [X] T061 [US3] `backend/src/modules/m08-review/routes.ts` `GET /reviews/queue`, `POST /reviews/verdict`, `POST /gates/G1/clear`, `POST /corrections/:id/approve` — 전문가 전용
- [X] T062 [P] [US3] `frontend/src/api/review.ts`, `stores/review.ts`
- [X] T063 [US3] `frontend/src/views/expert/ReviewWorkbenchView.vue` **S6** 큐·원문 대조·판정 폼·영향 범위·G4 차단 블록, 상단 적체 건수 (SD_02 §10) — `/frontend-design`

**Checkpoint**: 미검증 건이 쌓이지 않고 해제된다. P1 핵심 3개 스토리 완결.

---

## Phase 6: User Story 4 — 마감을 놓치지 않는 일정 관리 (P1)

**Goal**: 선택 정책의 마감·서류 일정을 캘린더에 등록하고 단계별 알림, 조기 마감 시 즉시 갱신 (UC7, S5)
**Independent Test**: 정책을 선택해 일정이 등록되고 알림이 예약된 뒤, 마감일을 변경하면 모든 등록자의 D-Day·알림이 갱신되고 변경 전후 알림이 생성되는지 확인.

- [X] T064 [P] [US4] `backend/src/modules/m07-calendar/schedule.ts` 마감·서류 마일스톤 산출 (FR-027)
- [X] T065 [P] [US4] `backend/src/modules/m07-calendar/google.ts` 외부 캘린더 연동 어댑터(Google, Apple은 인터페이스만) + 실패 시 재시도 후 인앱 대체 (FR-028)
- [X] T066 [US4] `backend/src/modules/m07-calendar/service.ts` 일정 등록·취소, `notification_schedule` 단계별 예약, 마감·취소 시 잔여 알림 취소 (FR-029) (T064·T065 의존)
- [X] T067 [US4] 마감 변동 이벤트 구독: 등록자 전원 일정·알림 갱신 + 전후 비교 알림 (FR-030) in `backend/src/modules/m07-calendar/service.ts`
- [X] T068 [US4] `backend/src/jobs/notify.job.ts` 알림 발송 워커(푸시 어댑터는 모의 구현)
- [X] T069 [US4] 일정과 독립된 사용자 통지 저장·조회(재스크리닝 결과 등, F-13) in `backend/src/modules/m07-calendar/notice.ts`
- [X] T070 [US4] `backend/src/modules/m07-calendar/routes.ts` `POST /events`, `GET /events`(`v_calendar_dday`), `DELETE /events/:id`, `POST /events/dispatch`, `GET /notices`
- [X] T071 [P] [US4] `frontend/src/api/calendar.ts`, `stores/calendar.ts`
- [X] T072 [US4] `frontend/src/views/CalendarView.vue` **S5** 월·목록 보기, D-Day, 변동 갱신 표시, 인앱 대체 안내·재연동 버튼 (SD_02 §9) — `/frontend-design`, `/animation-ux`
- [X] T073 [US4] S3 결과 카드에 [일정에 담기] 연결, S3·S5 D-Day 일치 확인 (FR-031) in `frontend/src/views/ScreeningView.vue`

**Checkpoint**: 찾은 혜택이 일정·알림으로 이어진다.

---

## Phase 7: User Story 5 — 동의 기반 마이데이터 연동 (P1)

**Goal**: 항목별 동의 후 소득분위·건보료·주거형태 연동, 미동의 폴백, 철회 시 즉시 파기 (UC4, S2, G3)
**Independent Test**: 동의 없이 연동 시도 시 G3로 차단되고 프로필만으로 계속 가능, 동의 후 마스킹 값으로 판정 반영, 철회 시 민감값·스냅샷 민감 항목이 파기되고 이력은 남는지 확인.

- [X] T074 [P] [US5] `backend/src/modules/m04-mydata/consent.ts` 항목별 동의(기본값 해제)·범위·유효기간·철회 (FR-015·FR-018)
- [X] T075 [P] [US5] `backend/src/modules/m04-mydata/provider.ts` 마이데이터 사업자 모의 어댑터(소득분위·건보료·주거형태)
- [X] T076 [US5] `backend/src/modules/m04-mydata/service.ts` 동의 확인 후에만 수집, 암호화 저장, 미동의 시 G3 기록·폴백, 연동 실패 폴백 (FR-016·FR-017) (T074·T075 의존)
- [X] T077 [US5] 철회 즉시 `mydata_value` 삭제 + `match_result` 판정 스냅샷 민감 항목 파기, 동의·접근 이력 보존 (FR-018, F-04) in `backend/src/modules/m04-mydata/revoke.ts`
- [X] T078 [US5] 열람·접근 이력을 M00 감사 서비스로 기록 (FR-046) in `backend/src/modules/m04-mydata/service.ts`
- [X] T079 [US5] M05가 `v_mydata_masked` 값을 사용하도록 연동, 철회·연동 후 재스크리닝 트리거 in `backend/src/modules/m05-screening/service.ts`
- [X] T080 [US5] `backend/src/modules/m04-mydata/routes.ts` `POST /consents`, `DELETE /consents/:id`, `GET /mydata`(마스킹 뷰)
- [X] T081 [P] [US5] `frontend/src/api/mydata.ts`, `stores/mydata.ts`
- [X] T082 [US5] `frontend/src/views/MydataConsentView.vue` **S2** 항목별 체크(사전 선택 없음), G3 차단 블록, 폴백 버튼(모양·문구로 차단과 구분, FR-044), 마스킹 표시, 철회 UI (SD_02 §6) — `/frontend-design`

**Checkpoint**: 마이데이터 유무와 관계없이 US1이 정확히 동작한다.

---

## Phase 8: User Story 6 — 어려운 공고를 쉬운 말로 (P2)

**Goal**: 공고를 핵심 요약과 준비 체크리스트로 제공, 실패 시 원문 링크 폴백 (UC6, S4)
**Independent Test**: 정책 선택 시 요약·체크리스트가 표시되고 같은 판본 재요청은 재사용되며, 생성 실패 시 '요약 미제공'과 원문 링크만 보이는지 확인.

- [X] T083 [US6] `backend/src/modules/m06-explain/service.ts` Claude로 요약·체크리스트 생성, 판본별 재사용, 실패·신뢰도 미달 시 미제공 처리 (FR-025·FR-026) — `/claude-api`
- [X] T084 [US6] `backend/src/modules/m06-explain/routes.ts` `POST /explanations/compose`, `GET /explanations/:id`
- [X] T085 [P] [US6] `frontend/src/api/explain.ts`
- [X] T086 [US6] `frontend/src/views/ExplainView.vue` **S4** 요약·체크리스트·실패 폴백, S3에서 진입 (SD_02 §8) — `/frontend-design`

---

## Phase 9: User Story 7 — 제휴 수요 집계와 성과 리포트 (P3)

**Goal**: 비식별 집계 기반 타겟 홍보·중개 요청 처리와 성과 리포트, 표본 부족 시 G5 (UC9, S7)
**Independent Test**: 제휴사 요청으로 세그먼트 집계가 나오되 개인 단위 데이터는 어디에도 없고, 임계 미달 세그먼트는 수치 없이 사유만 표시되는지 확인.

- [X] T087 [P] [US7] `backend/src/modules/m09-partner/activity.ts` 사용자 활동 비식별 기록·집계 원천 (F-10)
- [X] T088 [US7] `backend/src/modules/m09-partner/aggregate.ts` 지역·연령대·고용형태 집계, 임계 미달 세그먼트는 모든 수치 제외+G5 기록, 재평가 (FR-036·FR-037)
- [X] T089 [US7] `backend/src/modules/m09-partner/campaign.ts` B2G 푸시·배너, B2B 추천·중개만 허용, 수신 동의자에게만 발송·수신 거부 (FR-038·FR-039, F-05)
- [X] T090 [US7] `backend/src/modules/m09-partner/report.ts` 반응률·참여율 리포트, 요청 조직 계정(`partner_id`)에만 제공, 반출 감사 기록 (FR-040, F-06)
- [X] T091 [US7] `backend/src/modules/m09-partner/routes.ts` `POST /partnership-requests`, `POST /aggregates/export`, `GET /reports`
- [X] T092 [P] [US7] 수신 동의 토글 UI `frontend/src/views/MydataConsentView.vue` 또는 설정 화면에 추가
- [X] T093 [P] [US7] `frontend/src/api/partner.ts`
- [X] T094 [US7] `frontend/src/views/partner/PartnerReportView.vue` **S7** 요청·집계·리포트, G5 차단 블록 (SD_02 §11) — `/frontend-design`

---

## Phase 10: Polish & Cross-Cutting

- [X] T095 [P] 모든 화면 문구를 SD_05 기준으로 점검(청년 해요체·운영 명사형) 및 `/animation-ux`로 전환 효과 정리
- [X] T096 [P] 접근성·모바일 점검(차단 블록의 색 외 구분, 포커스 이동) — `/responsive-layout`
- [X] T097 [P] 민감정보 로그·응답 노출 점검, 감사 기록 누락 점검 (FR-017·FR-046)
- [X] T098 [P] 상수 확정 문서화: 추출 신뢰도, 표본율, 비식별 임계, 동의 유효기간, 알림 간격, 수집 주기, 보존기간 (SD_04 §9 #6) in `backend/src/common/constants.ts`
- [ ] T099 설계서 후속 수정 반영: UC_01 화면설계 비로그인 열람 제거 등 `design-review.md` 후속 조치 정리
- [ ] T100 Docker 이미지 빌드·Nginx HTTPS 프록시·CI 파이프라인 동작 검증
- [X] T101 각 스토리의 Independent Test를 순서대로 수행하고 결과를 `specs/001-youth-policy-matching/verification.md`에 기록

---

## Dependencies & Execution Order

- **Phase 1 → Phase 2 → 스토리**. Phase 2 완료 전 스토리 착수 불가.
- **US1**: Foundational만 필요(시드 룰셋 사용). **MVP 단독 가능.**
- **US2**: Foundational만 필요. US1의 실제 데이터 공급원.
- **US3**: US2의 룰셋·G1 기록이 있어야 의미 있음(시드로 대체 가능). 재스크리닝(T060)은 US1의 M05 필요.
- **US4**: US1(결과 선택)·US2(마감 변동 이벤트, T044) 연동. 일정 등록 자체는 시드 정책으로 독립 검증 가능.
- **US5**: US1 위에 얹힘(M05 연동 T079). 미동의 경로로 US1은 이 스토리 없이 동작.
- **US6**: US2의 공고 판본 필요. **US7**: US1 활동 데이터 필요, 가장 마지막.
- 스토리 내부: repo/service → routes → 프론트 api/store → view.

```text
Setup → Foundational ─┬─ US1 ─┬─ US4
                      ├─ US2 ─┼─ US3
                      │       └─ US6
                      └─ US5 (US1 위)           US7 (US1·US5 이후)
```

## Parallel Examples

- **Phase 2**: T014·T015·T016·T018, 프론트 T021~T028 동시 진행 (백엔드/프론트 팀 분리)
- **US1**: T030·T032·T036 동시 → T031·T033 → 프론트 T037·T040 병행
- **US2**: M01(T042~T047)과 M02(T048~T051)를 서로 다른 담당이 병렬, S0 화면(T052~)은 API 계약 확정 후 병행
- **US4·US5·US6**은 US1·US2 완료 후 서로 독립이라 병렬 가능

## Implementation Strategy

1. **MVP**: Phase 1 → 2 → **US1** 로 시드 데이터 기반 혜택 조회 데모 (T001~T041).
2. **데이터 연결**: US2 → US3 — 실제 수집·추출·검수 루프 완성(G1 방화벽이 작동해야 매칭 신뢰 가능, FR-021). US1~US3을 첫 출시 최소 범위로 권장.
3. **가치 완성**: US4(일정) → US5(마이데이터, 법무 확인 필요 영역).
4. **확장**: US6(P2) → US7(P3). 각 단계 끝에서 Independent Test 수행 후 다음 진행.

## 요약

- 총 작업: **101건** (Setup 7 · Foundational 22 · US1 12 · US2 13 · US3 9 · US4 10 · US5 9 · US6 4 · US7 8 · Polish 7)
