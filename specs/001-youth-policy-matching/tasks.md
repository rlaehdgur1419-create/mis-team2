# Tasks: 청년정책매칭플랫폼

**Input**:
- 계획: [plan.md](./plan.md) — 추적 매트릭스, A-01~A-09, D-01~D-08, P-01~P-11
- 명세: [spec.md](./spec.md), [design-review.md](./design-review.md)
- Phase 1 산출물: [data-model.md](./data-model.md), [contracts/openapi.yaml](./contracts/openapi.yaml), [research.md](./research.md), [quickstart.md](./quickstart.md)
- `Intent-Tasks.md`(사용할 스킬)
- `design/` 설계 모델: UC_00~09(유스케이스), SD_01(프로세스 P0~P5·IPO·게이트), SD_02·SD_05·UC_01 화면설계(UI/UX), SD_03·`ypm_ddl.sql`(DB), SD_04(모듈 M00~M09)

**Branch**: `001-youth-policy-matching`
**Tests**: spec에 테스트·TDD 요청이 없어 **테스트 작업은 만들지 않았다.** 각 단계의 Independent Test는 수동 또는 스크립트로 검증하는 기준이다. 자동 회귀 테스트(plan P-07)는 요청이 있을 때 추가한다.

## 이 문서의 상태

- **T001~T101 (+T020a)**: 1차 분할(plan 이전)의 작업이다. 번호와 완료 상태를 그대로 두고, 설계 추적 태그와 **실제 구현 경로**로 고쳤다. 완료 100건(1차 분할에서 빠진 관리 기능 T020a 포함), 미완 2건(T099, T100).
- **T102~T113**: plan.md의 후속 작업(P-01~P-11)을 사용자 스토리별로 나눈 **신규 작업**이다. 미완 12건이다.
- 1차 분할에서 경로가 실제와 달랐던 작업은 `⟲` 뒤에 실제 위치를 적었다. 도메인별 `api/*.ts`·`stores/*.ts` 파일은 만들지 않았고, 화면이 `frontend/src/api/client.ts`를 직접 쓴다.

## 표기

- `[P]`: 병렬로 할 수 있다(다른 파일이고 의존이 없다).
- `[USn]`: 소속 사용자 스토리.
- `⛔결정`: 사람의 결정이 있어야 착수할 수 있다.
- **추적 태그** `‹UC·P·S·M·G›`: 유스케이스 · 프로세스 IPO 단계(SD_01) · 화면(SD_02) · 모듈(SD_04) · 게이트
- **스킬** (Intent-Tasks.md): `/frontend-design`은 이 환경에 설치돼 있다. `/api-development`, `/authentication`, `/responsive-layout`, `/animation-ux`, `/component-architecture`는 Intent-Tasks.md에 적혀 있지만 **설치되지 않았다**. 해당 지침을 참고 표시로만 쓴다.

## 설계 → 단계 대응

| 단계 | 스토리 | UC | 프로세스 | 화면 | 모듈 | 게이트 |
|---|---|---|---|---|---|---|
| Phase 3 | US1 혜택 찾기 (P1) | UC3, UC5 | P1 1.1~1.2, P2 2.1~2.3 | S1, S3 | M03, M05 | G2 |
| Phase 4 | US2 수집·정리 (P1) | UC1, UC2 | P0 0.1~0.7 | S0 | M01, M02 | G0, G1 |
| Phase 5 | US3 검수·환류 (P1) | UC8 | P4 4.1~4.5 | S6 | M08 | G1 해제, G4 |
| Phase 6 | US4 일정 관리 (P1) | UC7 | P2 2.5, P3 3.1~3.4 | S5 | M07 | — |
| Phase 7 | US5 마이데이터 (P1) | UC4 | P1 1.3~1.6 | S2 | M04 | G3 |
| Phase 8 | US6 쉬운 해설 (P2) | UC6 | P2 2.4 | S4 | M06 | — |
| Phase 9 | US7 제휴 집계 (P3) | UC9 | P5 5.1~5.5 | S7 | M09 | G5 |

---

## Phase 1: Setup (공통 환경)

- [X] T001 루트에 `backend/`, `frontend/`, `backend/db/` 생성, `.gitignore`(`.env`, `node_modules`, `dist`) 갱신
- [X] T002 `backend/package.json`·`tsconfig.json`, 의존성 설치: express 5, mysql2, zod, bcryptjs, jsonwebtoken, node-cron, dotenv, tsx, typescript (R-01)
- [X] T003 [P] `frontend/` Vite + Vue 3 + TypeScript, vue-router·pinia
- [X] T004 [P] `backend/.env.example`(자리표시자만) + `backend/src/config/env.ts` zod 검증. **실제 값은 `backend/.env`에만 둔다**
- [X] T005 [P] ESLint 9 + typescript-eslint(+eslint-plugin-vue) + Prettier 3 in `backend/`, `frontend/`
- [X] T006 [P] `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `docker-compose.yml`
- [X] T007 [P] `.gitlab-ci.yml` (lint → check(typecheck·build) → build(이미지, main만))

---

## Phase 2: Foundational (모든 스토리의 선행 조건)

**⚠️ 이 단계가 끝나기 전에는 어떤 스토리도 시작할 수 없다.**

### 데이터베이스 ‹SD_03 전 영역›

- [X] T008 `design/ypm_ddl.sql` → `backend/db/schema.mariadb.sql` MariaDB 변환. 부분 UNIQUE는 생성 컬럼 `current_key`로, 트리거 3종은 서비스 로직으로 옮겼다 (F-17, R-03, plan A-05)
- [X] T009 설계 검토 보강 반영: `rule_type` 6종(F-02), `fit_result` 조건미확인(F-03), `sensitive_snapshot` 분리(F-04), `collection_run`(F-08), `subject_type` source(F-09), `user_activity`(F-10), `policy.current_deadline`(F-11), `correction_rule` 대상 연결(F-12), `app_user` 인증·`partner_id`·`user_profile.birth_ym`(F-14·F-06), `promo_consent`(F-05). 차이 목록은 data-model.md 'SD_03 대비 변경점'
- [X] T010 뷰 7개 (`v_verified_ruleset`, `v_match_with_verification`, `v_calendar_dday`, `v_collection_queue`, `v_review_queue`, `v_open_gate`, `v_mydata_masked`) in `backend/db/schema.mariadb.sql` (SD_03 D2·D4·D6)
- [X] T011 [P] `backend/db/apply.ts` 멱등 적용 (`npm run db:apply`, `--reset`)
- [X] T012 [P] `backend/db/seed/seed.ts`: RBAC 4역할·16권한, `data_source` 3종, `partner`, 역할별 데모 계정

### 백엔드 공통 ‹M00 + common›

- [X] T013 `backend/src/config/db.ts` mysql2 풀, `q`·`one`·`exec`·`tx`
- [X] T014 [P] `backend/src/common/crypto.ts` AES-256-GCM, 이메일 HMAC 해시, 이메일 마스킹 (FR-017, SD_03 D6)
- [X] T015 [P] `backend/src/common/dday.ts` 조회 시점 D-Day (FR-031, SD_03 D3)
- [X] T016 [P] `backend/src/middleware/error.ts`(오류 형식 `{error:{code,message,gate}}`), `backend/src/app.ts`·`server.ts`
- [X] T017 `backend/src/modules/m00-trace/` `recordGate`·`clearGate`·`audit`, `GET /gates`·`GET /trace/:type/:id`·`GET /audit`. 다른 모듈은 import하지 않는다 ‹M00 · G0~G5› (FR-041·046, SD_04 §7)
- [X] T018 [P] `backend/src/common/events.ts` 프로세스 내부 이벤트 버스 (SD_04 §6 환류 이벤트)

### 인증·역할 ‹UC3 사전조건, F-14›

- [X] T019 가입·로그인·로그아웃·JWT in `backend/src/modules/m03-profile/auth.routes.ts` (R-04) — `/authentication`(미설치, 참고)
- [X] T020 `backend/src/middleware/auth.ts` JWT 검증, `requirePerm()` RBAC (FR-001~003)
- [X] T020a ⟲ (1차 분할 누락분, 구현 완료) `backend/src/modules/admin/routes.ts` 사용자·역할·권한 관리 API, `frontend/src/views/admin/*` (plan A-01 예외 대상)

### 프론트엔드 공통 ‹SD_02 §3, SD_05›

- [X] T021 `frontend/src/styles/tokens.css`·`base.css`에 SD_05 토큰 이식 — `/frontend-design`
- [X] T022 [P] `frontend/src/api/client.ts` fetch 래퍼(토큰 부착, 오류 처리)
- [X] T023 [P] `frontend/src/stores/auth.ts`(권한 `can()`), `stores/toast.ts`
- [X] T024 `frontend/src/router/index.ts` `meta.perm` 가드 → `/forbidden`, HOME 역할 분기 (FR-001)
- [X] T025 [P] `frontend/src/components/GateBlock.vue` **C2** (FR-042~044, U1·U4·U5)
- [X] T026 [P] `frontend/src/components/VerifyBadge.vue` **C3** (FR-021, U2)
- [X] T027 [P] `frontend/src/components/ProgressRail.vue` **C1** + 큐 카운터 (FR-045, U7)
- [X] T028 [P] `frontend/src/components/LockedAction.vue` **C4**, 사유를 항상 표시 (FR-043, F-16)
- [X] T029 ⟲ `frontend/src/components/LoginDialog.vue`(LoginView 대신 대화상자), `views/SignupView.vue`, `views/HomeView.vue`, `components/AppHeader.vue` — `/responsive-layout`(미설치, 참고)

**Checkpoint**: DB 적용, 로그인, 역할 라우팅, 게이트 컴포넌트가 동작한다.

---

## Phase 3: User Story 1 — 내가 받을 수 있는 혜택 찾기 (P1) 🎯 MVP

**Goal**: 프로필 4항목을 입력하면 적합 정책을 우선순위·검증 상태·D-Day와 함께 보여 준다.
**추적**: ‹UC3·UC5 · P1 1.1~1.2, P2 2.1~2.3 · S1·S3 · M03·M05 · G2›
**Independent Test**: 시드 룰셋으로 프로필을 저장하고 결과를 기대 판정과 비교한다. 가구원 수를 빼면 422 `GATE_G2`와 차단 블록이 남는지 확인한다.

- [X] T030 [P] [US1] `backend/src/modules/m03-profile/service.ts` 4항목 검증·저장·부분 수정, 누락 시 G2 ‹P1 1.1·1.2›
- [X] T031 [US1] ⟲ `backend/src/modules/m03-profile/routes.ts` `POST /profiles`, `GET·PATCH /profiles/me` (SD_04 §8의 `/profiles/{id}`를 본인 전용으로 바꿈, plan A-04)
- [X] T032 [P] [US1] `backend/src/modules/m05-screening/rules.ts` 조건 6종 판별, 데이터가 없으면 조건미확인 (FR-019, F-02·F-03) ‹P2 2.2›
- [X] T033 [US1] `backend/src/modules/m05-screening/service.ts` '보류' 제외, 우선순위 정렬, 0건이면 `similar` (FR-020·021) ‹P2 2.3›
- [X] T034 [US1] `backend/src/modules/m05-screening/repo.ts` 룰셋 버전·`cond_snapshot`·`sensitive_snapshot` 고정 저장 (FR-023)
- [X] T035 [US1] `backend/src/modules/m05-screening/routes.ts` `POST /matches/screen`, `GET /matches`, `GET /matches/:id/evidence` (FR-024, SD_03 §12 경로 1)
- [X] T036 [P] [US1] ⟲ 시드 정책 37건(검증됨·검증 필요·보류)은 `backend/db/seed/seed.ts` 안에 있다 (`policies.sql`은 없음)
- [X] T037 [P] [US1] ⟲ 도메인별 api·store를 만들지 않고 화면이 `api/client.ts`를 직접 쓴다
- [X] T038 [US1] `frontend/src/views/ProfileView.vue` **S1**, G2 GateBlock + [해당 항목으로 이동] (SD_02 §5) — `/frontend-design`
- [X] T039 [US1] `frontend/src/views/ScreeningView.vue` **S3** 배지·D-Day·미확인 조건·0건 안내 (SD_02 §7)
- [X] T040 [P] [US1] ⟲ `frontend/src/components/PolicyCard.vue`, `components/EvidenceDrawer.vue` **C5** (EvidencePanel 대신)
- [X] T041 [US1] 진행 레일을 S1·S3에 연결, 모바일 점검

**Checkpoint**: US1 단독으로 시드 데이터 기준 end-to-end 동작.

---

## Phase 4: User Story 2 — 공고 자동 수집과 자격요건 정리 (P1)

**Goal**: 공고를 수집하고 자격요건을 구조화한다. 판정할 수 없는 건은 G1로 막는다.
**추적**: ‹UC1·UC2 · P0 0.1~0.7 · S0 · M01·M02 · G0·G1›, 인계 P0→P2·P0→P3 (SD_01 §9)
**Independent Test**: 모의 응답으로 한 주기를 돌린다. 신규·변동·실패, 룰셋 상태, 마감 이력, 게이트 이력, S0 표시를 확인한다. 비운영자는 수집·장애 정보를 볼 수 없어야 한다.

- [X] T042 [P] [US2] `backend/src/modules/m01-collect/connectors/` 인터페이스 + 모의 3종 (R-07, D-05) ‹P0 0.2›
- [X] T043 [US2] `backend/src/modules/m01-collect/service.ts` 우선 지역, 신규·변동 식별, 재시도 후 출처 단위 G0 (FR-004~006) ‹P0 0.1~0.3, G0›
- [X] T044 [US2] `deadline_history` 누적, `policy.current_deadline` 갱신, `deadline.changed` 발행 (FR-007·031) ‹P0 0.7, 인계 P0→P3›
- [X] T045 [US2] ⟲ `collection_run` 기록은 `backend/src/modules/m01-collect/service.ts`·`repo.ts` (F-08)
- [X] T046 [US2] `backend/src/jobs/collect.job.ts` (`COLLECT_CRON`). 수동 실행 API는 만들지 않는다 (FR-013)
- [X] T047 [US2] `backend/src/modules/m01-collect/routes.ts` `GET /policies`, `GET /collection/dashboard` (FR-012)
- [X] T048 [P] [US2] `backend/src/modules/m02-extract/parser.ts` 원문 텍스트, 파싱 실패 처리 ‹P0 0.4›
- [X] T049 [P] [US2] `backend/src/modules/m02-extract/llm.ts` Claude API 추출과 규칙 기반 대체 (R-06)
- [X] T050 [US2] `backend/src/modules/m02-extract/service.ts` 신뢰도·필수 항목 점검, 상태 결정, G1, 판본별 버전 (FR-008~011) ‹P0 0.5·0.6› — **상태 결정이 FR-021과 다르다 → T102**
- [X] T051 [US2] `backend/src/modules/m02-extract/routes.ts` `POST /rulesets/compose`, `GET /rulesets/:id`, `collect.completed` 구독 (UC1 «include» UC2)
- [X] T052 [P] [US2] ⟲ 도메인별 api·store를 만들지 않았다(T037과 같음)
- [X] T053 [US2] `frontend/src/views/ops/CollectionMonitorView.vue` **S0** (FR-012·013, `design/UC_01_..._화면설계.html`) — `/frontend-design`
- [X] T054 [US2] 운영자 라우트 가드 (FR-003) — **공개 HOME API로 노출되는 문제가 남아 있다 → T104**

### 신규 (plan P-01·P-02)

- [X] T102 [US2] ⛔결정 **FR-021과 추출 상태 전이 일치** (plan D-01·P-02). 아래 중 하나를 고르고 결정을 `spec.md` Clarifications에 기록한다. ✅ 2026-12-03 **(A) 선택**, spec Clarifications Session 2026-12-03에 기록
  - **(A) 코드를 명세에 맞춘다.** `backend/src/modules/m02-extract/service.ts`의 `pass`·`status` 계산(현재 36~37행)을 바꾼다.
    - `confidence ≥ C.EXTRACT_CONFIDENCE_MIN` 이고 필수 항목이 없으면 `'검증됨'`(`queued_at=NULL`, G1 없음)
    - 신뢰도는 미달이지만 필수 항목이 다 있으면 `'검증필요'`(검수 큐 자동 등록, G1 없음)
    - 필수 항목 누락이나 파싱 실패면 `'보류'` + G1
  - **(B) 명세를 코드에 맞춘다.** `spec.md`의 FR-021, US2 시나리오 5·6, Clarification 1의 문구를 바꾼다. 통과 건도 '검증 필요'로 노출하고 전문가 판정 뒤에만 '검증됨'이 되게 하고, 미달 건은 '보류'로 둔다. SD_01 G1 통과 조건과 같아진다.
- [X] T103 [US2] T102 결정을 반영한다(T102 이후). ✅ 2026-12-03 완료: 상태 계산 변경, 규칙 기반 추출기에 단서 조항 감점 추가, 카탈로그 11건 `ambiguous`, 시드 재생성(검증됨 28·검증필요 4·보류 5), data-model 상태 전이도 갱신, US2 재검증(verification.md)
  - (A)를 고르면: `backend/src/modules/m08-review/queue.ts`의 `ruleset.composed` 구독이 `'검증됨'`을 건너뛰는지 확인한다(이미 그렇다). `backend/db/seed/seed.ts`의 룰셋 분포를 새 규칙에 맞게 다시 만든다. `npm run db:reset` 후 US2 Independent Test를 다시 수행한다.
  - (B)를 고르면: 코드는 그대로 두고 `plan.md` D-01을 '해소'로 표시한다.
  - 두 경우 모두 `data-model.md`의 `eligibility_ruleset` 상태 전이도를 갱신한다.
- [X] T104 [P] [US2] **공개 대시보드에서 운영 지표 분리** (plan D-03·P-01, FR-003) ‹S0 · M00› ✅ 2026-12-02 완료: 비로그인 overview에 운영 필드 없음, `/dashboard/ops` 비로그인 401·청년 403·운영자·전문가 200 (curl). 홈 화면 브라우저 확인은 미수행
  1. `backend/src/modules/dashboard/routes.ts`: `GET /dashboard/overview`(공개) 응답에서 `gates`, `gateTotals`, `collection`, `lastRun`, `kpi.review_pending`, `kpi.needs_review`, `kpi.on_hold`, `kpi.verdicts`, `kpi.corrections`를 뺀다.
  2. 같은 파일에 `GET /dashboard/ops`(`requirePerm('collection:monitor', 'review:work')`)를 추가하고, 뺀 필드를 여기로 옮긴다.
  3. `frontend/src/views/HomeView.vue`: 게이트 현황, 수집 추이 차트, 검수 대기 지표(현재 74·92·93·103행이 쓰는 값)는 `auth.can('collection:monitor') || auth.can('review:work')`일 때만 `/dashboard/ops`를 불러 그린다. 비로그인에게는 그 영역을 그리지 않는다.
  4. `specs/001-youth-policy-matching/contracts/openapi.yaml`의 `/dashboard/overview` 경고 문구를 지우고 `/dashboard/ops`를 추가한다.
  5. 확인: 비로그인으로 `curl /api/dashboard/overview`를 호출하면 응답에 `gates`·`lastRun`이 없다. 청년 토큰으로 `/api/dashboard/ops`를 호출하면 403이다.

**Checkpoint**: 수집 → 추출 → 매칭이 실제 데이터로 이어지고, 운영 정보는 권한이 있는 사람만 본다.

---

## Phase 5: User Story 3 — 전문가 검수와 판별 규칙 환류 (P1)

**Goal**: 미검증 큐·표본을 판정해 G1을 해제하고, 규칙을 보정하고, 다시 스크리닝한다.
**추적**: ‹UC8 · P4 4.1~4.5 · S6 · M08 · G1 해제·G4›, 인계 P2→P4·P4→P2, UC8 «extend» UC5
**Independent Test**: 미검증 룰셋을 '적합'으로 판정하면 검증됨이 되고 G1이 해제된다. 오매칭은 사유가 없으면 400이다. 공유 규칙을 보정하면 G4로 막히고, 승인하면 다시 스크리닝된다.

- [X] T055 [P] [US3] `backend/src/modules/m08-review/queue.ts` 미검증 큐·정기 표본 자동 적재. 폴링이 아니라 이벤트 구독이다 (FR-032, F-15, plan A-03) ‹P4 4.1›
- [X] T056 [US3] `backend/src/modules/m08-review/service.ts` 판정 기록, 오매칭 사유 필수 (FR-033) ‹P4 4.2·4.3›
- [X] T057 [US3] ⟲ '적합'이면 M02 `markVerified`로 검증됨 전이 + G1 해제 (FR-034). **이벤트가 아니라 동기 직접 호출로 구현됐다 → T105**
- [X] T058 [US3] 추출 오류 → 재추출(`composeRuleset`) 후 다시 판정 (F-12)
- [X] T059 [US3] `backend/src/modules/m08-review/correction.ts` 영향 정책 산출, 2개 이상이면 G4 (FR-035) ‹P4 4.4, G4›
- [X] T060 [US3] `backend/src/modules/m05-screening/rescreen.ts` `rescreen.requested` 구독, 결과 통지 (FR-022) ‹P4 4.5›
- [X] T061 [US3] `backend/src/modules/m08-review/routes.ts` `/reviews/queue`, `/reviews/:id`, `/reviews/verdict`, `/corrections/preview`, `/corrections/:id/approve`, `/gates/G1/clear`, `/reviews/request`(C6)
- [X] T062 [P] [US3] ⟲ 도메인별 api·store를 만들지 않았다
- [X] T063 [US3] `frontend/src/views/expert/ReviewWorkbenchView.vue` **S6** (SD_02 §10) — `/frontend-design`

### 신규 (plan P-10)

- [X] T105 [US3] ⛔결정 **M08→M02 환류를 이벤트로 전환** (plan A-02·P-10, SD_04 §6·§8). 권장안은 전환이다. 전환하지 않기로 하면 SD_04 §9에 예외로 등재하고 이 작업을 닫는다. ✅ 2026-12-03 **전환 완료**: M08의 M02 import 0건, 3개 이벤트 구독, 실패 시 '환류실패' 감사, S6 재조회. 계획과 다른 점: 보정 반영 뒤 재스크리닝 요청을 M08이 아니라 M02 구독자가 보낸다(반영이 끝난 뒤 보내야 하므로)
  1. `backend/src/modules/m08-review/service.ts`: `markVerified`·`composeRuleset` import를 지운다. '적합' 판정을 저장한 뒤 `emit('review.verified', { rulesetId, actor })`를, 추출 오류 판정 뒤 `emit('review.reextract', { docId, actor })`를 보낸다.
  2. `backend/src/modules/m08-review/correction.ts`: `applyCorrection` import를 지운다. 승인한 뒤 `emit('correction.approved', { correctionId, policyIds, rule, actor })`를 보낸다.
  3. `backend/src/modules/m02-extract/service.ts`의 `registerExtractSubscribers()`에 세 이벤트 구독을 추가한다. 각각 `markVerified`, `composeRuleset`, `applyCorrection`을 실행하고, 실패하면 M00 `audit('환류실패', ...)`에 남긴다.
  4. 확인: `grep -n "m02-extract" backend/src/modules/m08-review/*.ts`의 결과가 없다. US3 Independent Test를 다시 수행한다.
  5. 응답 변화: 판정 응답 시점에는 룰셋이 아직 검증됨이 아닐 수 있다. S6 화면은 판정 후 `/reviews/queue`를 다시 불러오도록 확인한다(`frontend/src/views/expert/ReviewWorkbenchView.vue`).

**Checkpoint**: 미검증 건이 쌓이지 않고 해제된다. P1 핵심 3개 스토리가 완결된다.

---

## Phase 6: User Story 4 — 마감을 놓치지 않는 일정 관리 (P1)

**Goal**: 고른 정책의 마감·서류 일정을 캘린더에 등록하고, 단계별로 알리고, 조기 마감이면 바로 갱신한다.
**추적**: ‹UC7 · P2 2.5, P3 3.1~3.4 · S5 · M07›, UC5 «include» UC7, 인계 P0→P3·P2→P3
**Independent Test**: 정책을 담으면 일정 2건과 알림이 예약된다. 마감이 바뀌면 등록자 전원의 D-Day·알림이 갱신되고 변경 전후 통지가 생긴다. 외부 캘린더가 실패하면 인앱으로 대체된다.

- [X] T064 [P] [US4] `backend/src/modules/m07-calendar/schedule.ts` 마일스톤 (FR-027) ‹P3 3.1›
- [X] T065 [P] [US4] `backend/src/modules/m07-calendar/google.ts` 어댑터, 실패하면 인앱 대체 (FR-028, D-04) ‹P3 3.2›
- [X] T066 [US4] `backend/src/modules/m07-calendar/service.ts` 등록·취소, 알림 예약·취소 (FR-029) ‹P3 3.3›
- [X] T067 [US4] `deadline.changed` 구독 → 일정·알림 갱신, 전후 통지 (FR-030) ‹P3 3.4›
- [X] T068 [US4] `backend/src/jobs/notify.job.ts` 10분 주기 발송
- [X] T069 [US4] `backend/src/modules/m07-calendar/notice.ts` `user_notice` (F-13)
- [X] T070 [US4] `backend/src/modules/m07-calendar/routes.ts` `/events`, `/events/:id`, `/events/:id/reconnect`, `/events/dispatch`, `/notices`, `/notices/read`
- [X] T071 [P] [US4] ⟲ 도메인별 api·store를 만들지 않았다
- [X] T072 [US4] `frontend/src/views/CalendarView.vue` **S5** (SD_02 §9) — `/frontend-design`
- [X] T073 [US4] S3 [캘린더에 담기] 연결, S3·S5 D-Day 일치 (FR-031)

**Checkpoint**: 찾은 혜택이 일정과 알림으로 이어진다.

---

## Phase 7: User Story 5 — 동의 기반 마이데이터 연동 (P1)

**Goal**: 항목별로 동의를 받아 연동하고, 미동의면 폴백을 열어 두고, 철회·만료 시 즉시 파기한다.
**추적**: ‹UC4 · P1 1.3~1.6 · S2 · M04 · G3›, 인계 P1→P2 (만료 조건: 동의 철회)
**Independent Test**: 항목 없이 연동하면 422 `GATE_G3`가 나오고 폴백으로 계속할 수 있다. 동의 후에는 마스킹 값만 보인다. 철회하면 값과 민감 스냅샷이 파기되고 이력은 남는다. **유효기간이 지나도 같은 파기가 일어나야 한다(T106).**

- [X] T074 [P] [US5] `backend/src/modules/m04-mydata/consent.ts` 항목별 동의(기본값 해제)·유효기간 (FR-015) ‹P1 1.4, G3›
- [X] T075 [P] [US5] `backend/src/modules/m04-mydata/provider.ts` 모의 사업자 (D-05) ‹P1 1.5›
- [X] T076 [US5] `backend/src/modules/m04-mydata/service.ts` 동의 확인 후 수집, 암호화, G3, 실패 폴백 (FR-016·017) ‹P1 1.6›
- [X] T077 [US5] `backend/src/modules/m04-mydata/revoke.ts` 철회 즉시 파기 (FR-018, F-04)
- [X] T078 [US5] 열람·접근 이력과 M00 감사 (FR-046)
- [X] T079 [US5] M05가 동의 범위의 값만 쓰고, 연동·철회 후 다시 스크리닝
- [X] T080 [US5] `backend/src/modules/m04-mydata/routes.ts` `GET /mydata`, `POST /consents`, `POST /consents/fallback`, `DELETE /consents/:id`
- [X] T081 [P] [US5] ⟲ 도메인별 api·store를 만들지 않았다
- [X] T082 [US5] `frontend/src/views/MydataConsentView.vue` **S2** (SD_02 §6, F-16) — `/frontend-design`

### 신규 (plan P-08·P-09)

- [X] T106 [US5] **동의 만료 파기** (plan D-07·P-08, SC-002, spec Edge Case) ✅ 2026-12-02 완료: `expireDue()`(revoke.ts) + `consent-expiry.job.ts`(매일 03:00) + `consent.expired`→M07 통지. 시드 대신 QA 신규 계정으로 검증(기존 데이터 보존): 민감값 2→0, 스냅샷 35→0, 이력 '유효기간 만료' 1, 통지 1
  1. `backend/src/modules/m04-mydata/revoke.ts`에 `expire(consentId)`를 추가한다. 기존 `revoke()`의 전체 철회 분기와 같은 파기를 하되, 접근 이력은 `logAccess(userId, consentId, '철회', '유효기간 만료', c)`로 남긴다(`access_type` CHECK는 4종뿐이다).
  2. `backend/src/jobs/consent-expiry.job.ts`를 새로 만든다. 매일 03:00 Asia/Seoul에 `SELECT consent_id, user_id FROM mydata_consent WHERE consent_status='동의' AND valid_until < CURDATE()`를 조회하고, 결과마다 `expire()`를 실행한 뒤 `emit('rescreen.requested', { userIds, reason: '동의 만료' })`와 `emit('consent.expired', { userId })`를 보낸다.
  3. `backend/src/modules/m07-calendar/notice.ts`(M07 소유 `user_notice`)에서 `consent.expired`를 구독해 '시스템' 통지("마이데이터 동의 기간이 끝나 연동 정보를 지웠어요. 다시 연동할 수 있어요")를 만든다.
  4. `backend/src/server.ts`에 잡 시작과 구독 등록을 추가한다.
  5. 확인: 시드 사용자 하나의 `valid_until`을 어제로 바꾸고 잡 함수를 직접 실행한다. `mydata_value`가 0행인지, `sensitive_snapshot`이 NULL인지, 통지가 1건인지 확인한다.
- [X] T107 [P] [US5] **`match_result` 쓰기 소유 정리** (plan A-01·P-09, SD_04 §3) ✅ 2026-12-02 완료: youth03 철회 시 mydata_value 3→0, sensitive_snapshot 31→0, 철회 이력 1건
  1. `backend/src/modules/m05-screening/repo.ts`에 `purgeSensitive(userId, conn)`를 추가한다. 하는 일은 `UPDATE match_result SET sensitive_snapshot=NULL WHERE user_id=? AND sensitive_snapshot IS NOT NULL`이다.
  2. `backend/src/modules/m04-mydata/revoke.ts`의 직접 UPDATE(현재 주석 "파기 전용 예외" 바로 아래)를 `purgeSensitive(userId, c)` 호출로 바꾼다. 같은 트랜잭션을 유지해 즉시 파기를 보장한다.
  3. 확인: `grep -rn "UPDATE match_result" backend/src/modules | grep -v m05-screening`의 결과가 없다.

**Checkpoint**: 마이데이터 유무와 관계없이 US1이 정확히 동작하고, 철회·만료 후에는 민감값이 남지 않는다.

---

## Phase 8: User Story 6 — 어려운 공고를 쉬운 말로 (P2)

**Goal**: 공고를 핵심 요약과 준비 체크리스트로 보여 주고, 실패하면 원문 링크를 안내한다.
**추적**: ‹UC6 · P2 2.4 · S4 · M06›, UC5 «extend» UC6
**Independent Test**: 해설을 요청하면 요약과 체크리스트가 나오고, 같은 판본을 다시 요청하면 `reused=true`다. 실패하면 '요약 미제공'과 원문 링크가 나온다.

- [X] T083 [US6] `backend/src/modules/m06-explain/service.ts` 판본별 캐시, 실패하면 미제공 (FR-025·026, R-06)
- [X] T084 [US6] ⟲ `backend/src/modules/m06-explain/routes.ts` `POST /explanations/compose`, `GET /explanations/policy/:policyId` (`/explanations/:id` 대신, plan A-04)
- [X] T085 [P] [US6] ⟲ 도메인별 api·store를 만들지 않았다
- [X] T086 [US6] `frontend/src/views/ExplainView.vue` **S4** (SD_02 §8) — `/frontend-design`

---

## Phase 9: User Story 7 — 제휴 수요 집계와 성과 리포트 (P3)

**Goal**: 비식별 집계로 타겟 홍보·중개를 처리하고 성과를 리포트한다. 표본이 부족하면 G5로 막는다.
**추적**: ‹UC9 · P5 5.1~5.5 · S7 · M09 · G5›, 인계 '전체 → P5'(비식별 투영, SD_04 M05→M09)
**Independent Test**: 개인 식별 값이 어디에도 없다. 임계 미달 세그먼트는 수치 없이 사유만 나온다. 제휴사는 자기 조직 건만 본다.

- [X] T087 [P] [US7] `backend/src/modules/m09-partner/activity.ts` `user_activity` (F-10)
- [X] T088 [US7] `backend/src/modules/m09-partner/aggregate.ts` 세그먼트 집계, G5, 재평가 (FR-036·037) ‹P5 5.2, G5›
- [X] T089 [US7] `backend/src/modules/m09-partner/campaign.ts` 채널 제한, 수신 동의자만 (FR-038·039) ‹P5 5.3›
- [X] T090 [US7] `backend/src/modules/m09-partner/report.ts` 조직별 리포트, 반출 감사 (FR-040) ‹P5 5.4·5.5›
- [X] T091 [US7] `backend/src/modules/m09-partner/routes.ts` `/partnership-requests`, `/partnership-requests/:id/aggregates`, `/aggregates/export`, `/campaigns`, `/reports`, `/aggregates/reevaluate`
- [X] T092 [P] [US7] ⟲ 수신 동의 토글 `PATCH /auth/me/promo-consent` + 화면 연결
- [X] T093 [P] [US7] ⟲ 도메인별 api·store를 만들지 않았다
- [X] T094 [US7] `frontend/src/views/partner/PartnerReportView.vue` **S7** (SD_02 §11) — `/frontend-design`

---

## Phase 10: Polish & Cross-Cutting

- [X] T095 [P] 문구 점검(SD_05: 청년 해요체, 운영 명사형)
- [X] T096 [P] 접근성·모바일 점검(색 외 구분, 포커스 이동, SD_02 §13)
- [X] T097 [P] 민감정보 로그·응답 노출, 감사 누락 점검 (FR-017·046)
- [X] T098 [P] 설계 미확정 상수를 [제안값]으로 문서화 `backend/src/common/constants.ts` (R-12)
- [X] T099 설계서 후속 수정 (plan P-06). `design-review.md` F-01·F-04·F-07 등의 '후속 조치'와 plan A-01~A-09를 `design/` 각 문서(UC_01 화면설계, SD_02, SD_03, SD_04 §3·§8·§9)에 반영할 수정안을 `specs/001-youth-policy-matching/design-followup.md`로 정리한다. 설계서 원본은 담당자 승인 뒤에 고친다. ✅ 2026-12-02 수정안 작성: `design-followup.md`(문서별 위치·현재·수정안·근거·승인자). 설계서 원본 반영은 담당자 승인 후
- [ ] T100 Docker 이미지 빌드·CI 실행 검증 (plan P-05). `docker compose build` → `docker compose up`, `curl :9512/api/health`, GitLab 파이프라인 1회 실행. 결과를 `verification.md`에 기록한다. ◐ 2026-12-02 부분: 이미지 2종 빌드 성공, 운영과 겹치지 않는 포트(19532·19512)로 실행해 health·`/api` 프록시·SPA 라우팅 200 확인 후 삭제. `docker compose up`은 운영 포트(9532·9512)와 충돌해 실행하지 않음. **GitLab 파이프라인은 원격 push가 필요해 미실행**
- [X] T101 Independent Test 수행 → `verification.md`

### 신규 (plan P-01~P-11 중 공통)

- [X] T108 [P] **`app_user` 쓰기 소유 정리** (plan A-01·P-09). `backend/src/modules/m03-profile/service.ts`에 `setRole(userId, role)`, `setActive(userId, active)`, `setPartner(userId, partnerId)`를 추가한다. `backend/src/modules/admin/routes.ts`의 `PATCH /admin/users/:id`는 직접 UPDATE 대신 이 함수를 호출한다. 검증 로직(`SELF`, 역할 enum)은 routes에 둔다. 확인: `grep -n "UPDATE app_user" backend/src/modules/admin`의 결과가 없다. ✅ 2026-12-02 완료: 비활성화→로그인 403→재활성화, SELF·PARTNER_REQUIRED 422 유지
- [X] T109 [P] **전역 장애 배너** (plan P-11, SD_02 §13, spec Edge Case '서비스 장애') ✅ 2026-12-02 완료: 백엔드가 없는 프록시(9599)로 띄운 빌드에서 배너 표시 확인(헤드리스 Chrome). 정상 백엔드 쪽 화면은 Chrome 충돌로 확인 못 함
  1. `frontend/src/stores/status.ts`(Pinia)를 만든다. 상태는 `degraded: boolean`, `since`다.
  2. `frontend/src/api/client.ts`: fetch가 네트워크 오류를 내거나 응답이 5xx면 `degraded=true`로 바꾼다. 성공 응답이 오면 해제한다.
  3. `frontend/src/App.vue`: `degraded`이면 상단에 사라지지 않는 배너를 띄운다. 문구는 "일시적으로 연결이 원활하지 않아요. 입력하신 내용은 그대로 있어요". 장애 중에는 30초마다 `/api/health`를 다시 확인한다.
  4. 화면은 언마운트하지 않아 입력값을 유지한다. 토스트로 대신하지 않는다(U1).
  5. 확인: 백엔드를 멈추면(`./check_project.sh stop`의 백엔드만) 배너가 뜨고, 다시 켜면 사라진다.
- [X] T110 **운영 상수를 설정으로 이전** (plan D-08·P-04, spec '재배포 없이 바꿀 수 있는 설정') ✅ 2026-12-02 완료: `app_setting`(덮어쓴 값만 저장, 시드 행 없음) + `common/settings.ts` 동기 캐시 `cfg()`(시작 시 로드·60초·변경 즉시 갱신) + `/admin/settings` API·화면. 계획과 다른 점: `await get()` 대신 동기 `cfg()`(일정 계산이 동기라서). 비로그인 401·청년·전문가 403·관리자 200, 잘못된 값 422, 변경·복원 감사 기록
  1. `backend/db/schema.mariadb.sql`에 `app_setting(setting_key VARCHAR(40) PK, setting_value VARCHAR(200) NOT NULL, updated_at DATETIME, updated_by INT)`를 추가한다. 시드에는 현재 `C` 값을 넣는다.
  2. `backend/src/common/settings.ts`를 새로 만든다. 60초 캐시 `get(key)`를 두고, 행이 없으면 `C` 기본값을 쓴다.
  3. 사용처 8곳(`C.EXTRACT_CONFIDENCE_MIN`, `SAMPLE_RATE`, `ANON_THRESHOLD`, `CONSENT_VALID_DAYS`, `NOTIFY_STAGES`, `DOC_PREP_DAYS_BEFORE`, `COLLECT_RETRY`, `PRIORITY_REGIONS`)을 `await settings.get(...)`으로 바꾼다.
  4. `backend/src/modules/admin/routes.ts`에 `GET·PUT /admin/settings`(`admin:roles`)를 추가하고, 바꿀 때마다 M00 `audit`를 남긴다.
  5. contracts와 quickstart §6을 갱신한다.
- [ ] T111 ⛔결정 **설계 미확정 상수 확정** (plan P-04, SD_01 §11-3). spec '운영 설정값' 표의 결정 주체(운영·행정 전문가·기획·법무·개인정보보호 담당)에게 [제안값]의 승인이나 수정을 받는다. 결과는 T110의 `app_setting` 시드와 spec 표에 기록한다. 대상은 신뢰도 임계, 표본율, 알림 단계, 동의 유효기간, 비식별 임계, 보존기간, 수집 주기, 서류 준비 규칙이다.
- [ ] T112 ⛔결정 **평문 접속정보 처리** (plan C14·P-03). 팀 결정 전에는 **아무것도 실행하지 않는다.**
  - 선택지 ①: DB 비밀번호를 바꾼다. `backend/.env` 한 줄만 고치고 `./check_project.sh restart`를 실행한다.
  - 선택지 ②: `Intent-Plan.md`·`Intent-Plan-backup.md`의 값을 "`backend/.env` 참조"로 바꾼다.
  - 선택지 ③: push 전에 커밋 843d16c의 기록을 다시 만든다.
  - README의 데모 관리자 계정 공개 여부도 함께 정한다.
- [ ] T113 **변경 검증과 문서 동기화** (T102~T111 이후). 바뀐 스토리의 Independent Test를 다시 수행하고 `verification.md`에 추가한다. 대상은 US2(T103·T104), US3(T105), US5(T106·T107), 공통(T108~T110)이다. `plan.md`의 D·A·P 항목 상태와 `contracts/openapi.yaml`, `data-model.md`를 갱신한다. `npm run lint`·`format:check`·`typecheck`(backend), `npm run build`(frontend)를 통과해야 한다. ◐ 2026-12-02 부분: T104·T106~T110 재검증과 문서 동기화(plan·contracts·data-model·quickstart) 완료. ◐ 2026-12-03: T102·T103·T105 재검증(US2·US3)과 plan D-01·A-02·C4·P-02·P-10, contracts(verdict·approve), data-model, design-followup 갱신, lint·format·typecheck·build 통과. **T111 결정 후 해당 부분만 남음**

---

## Dependencies & Execution Order

**기존 (T001~T101, 완료)**

- Phase 1 → Phase 2 → 스토리 순서다.
- 공급 순서는 SD_04 §6-1을 따른다: M01·M03·M04 → M02 → M05 → M06·M07·M08·M09.
- US1은 시드만으로 단독 동작한다. US3은 US2의 G1, US4는 US1·US2(마감 이벤트), US5는 US1(M05) 위에서 동작한다. US7이 마지막이다.

**신규 (T102~T113)**

```text
T102 ⛔ ──▶ T103 ─┐
T104 ─────────────┤
T105 ⛔ ──────────┤
T106 ─────────────┤
T107 ─────────────┼──▶ T113 (재검증·문서 동기화)
T108 ─────────────┤
T109 ─────────────┤
T110 ──▶ T111 ⛔ ─┘
T112 ⛔ (독립, push 전 필수)
T099, T100 (독립)
```

- 같은 파일을 건드리는 작업은 순서대로 한다.
  - T106과 T107은 둘 다 `m04-mydata/revoke.ts`를 고친다 → **T107 먼저**, T106 뒤.
  - T108과 T110은 둘 다 `admin/routes.ts`를 고친다 → T108 먼저.
  - T105와 T103은 `m02-extract/service.ts`가 겹칠 수 있다 → T103 먼저.
- **출시 차단**(plan '출시 차단' ✅): T102·T103, T104, T106, T110·T111, T112.

## Parallel Examples

- **바로 시작할 수 있는 독립 작업**(결정 불필요, 파일이 겹치지 않음): T104(dashboard·HomeView), T107(m05 repo·m04 revoke), T108(m03·admin), T109(frontend status·App·client).
- **결정을 기다리는 작업**: T102, T105, T111, T112는 담당자에게 동시에 요청할 수 있다.
- **US5 안에서**: T107 → T106 (같은 파일).

## Implementation Strategy

1. **출시 차단 해소 (최우선)**: T104 → T107 → T106 → T102 결정 → T103. 보안·개인정보·명세 정합 항목이다(SC-002, FR-003, FR-021).
2. **설계 정합**: T105, T108. SD_04 불변식 C1·C4를 회복한다.
3. **운영성**: T110 → T111, T109.
4. **배포 준비**: T112(push 전 필수) → T100 → T099.
5. 각 단계 끝에 T113의 해당 부분(재검증)을 수행한다.
6. MVP 범위는 그대로다. 1차 MVP였던 US1(T001~T041)은 완료했고, 첫 출시 권장 범위는 US1~US3 + 위 1번이다.

## 요약

| 구분 | 작업 수 | 완료 | 미완 |
|---|---:|---:|---:|
| Phase 1 Setup | 7 | 7 | 0 |
| Phase 2 Foundational | 23 (T020a 포함) | 23 | 0 |
| US1 (P1) | 12 | 12 | 0 |
| US2 (P1) | 16 | 14 | 2 (T102 ⛔, T103) |
| US3 (P1) | 10 | 9 | 1 (T105 ⛔) |
| US4 (P1) | 10 | 10 | 0 |
| US5 (P1) | 11 | 11 | 0 |
| US6 (P2) | 4 | 4 | 0 |
| US7 (P3) | 8 | 8 | 0 |
| Polish | 13 | 9 | 4 (T100 ◐, T111 ⛔, T112 ⛔, T113 ◐) |
| **합계** | **114** | **107** | **7** (⛔결정 4 · 결정 후속 1 · 부분 2) |
