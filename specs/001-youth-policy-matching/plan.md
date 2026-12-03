# Implementation Plan: 청년정책매칭플랫폼

**Branch**: `001-youth-policy-matching` | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)
**Input**:
- 명세: `specs/001-youth-policy-matching/spec.md` (+ [design-review.md](./design-review.md) F-01~F-18)
- 기술 스택: `Intent-Plan.md`
- 설계 모델 (`design/`):
  - 유스케이스: `UC_00`(개요), `UC_01~09`
  - 프로세스: `SD_01`(P0~P5, IPO, 인계 계약, 게이트 맵)
  - UI/UX: `SD_02`(화면 S0~S7, 원칙 U1~U7, 컴포넌트 C1~C7), `SD_05`(스타일가이드), `UC_01` 화면설계
  - 데이터베이스: `SD_03`, `ypm_ddl.sql`
  - 아키텍처: `SD_04`(모듈 M00~M09, 쓰기 소유, 의존 규칙)

> **작성 시점 주의**: 구현(커밋 `e08a627`)이 끝난 뒤에 작성한 plan이다. 그래서 이 문서는 **설계 모델 → 명세 → 구현**의 추적 관계를 고정하고, 설계나 명세와 다르게 구현된 곳을 드러내는 데 목적이 있다. 우선순위는 Clarification 결정이 있는 명세가 가장 높고, 그다음 SD_05, SD_02 순이다(spec Assumptions).
> **비밀값 미기재**: DB 호스트·포트·계정·비밀번호와 JWT·암호화 키는 어떤 산출물에도 쓰지 않는다. 값은 `backend/.env`(gitignore)에만 두고, 키 이름은 `backend/.env.example`을 따른다.

## Summary

흩어진 청년 정책 공고를 모아 자격요건을 정리하고, 사용자 조건과 대조해 받을 수 있는 혜택을 찾은 뒤 마감까지 관리해 주는 서비스다. 설계는 **UC 9개 → 프로세스 6개(P0~P5) → 화면 9개(HOME, S0~S7) → 테이블 27개 → 모듈 10개(M00~M09)**로 이어진다. 프로세스 사이의 차단은 **게이트 6개(G0~G5)**로 표현한다.

기술 접근 (Intent-Plan):
- Vue 3 SPA와 Express REST API를 분리한다.
- MariaDB에는 SQL을 직접 쓴다(mysql2).
- 설계 DDL(PostgreSQL 구문)은 MariaDB로 변환했고, DDL 트리거 3종은 소유 모듈의 서비스 로직으로 옮겼다.
- 외부 액터(공공데이터원, 마이데이터 사업자, 외부 캘린더)는 어댑터 뒤의 모의 구현이다.
- AI 문서분석엔진은 `ANTHROPIC_API_KEY`가 있으면 Claude API를 쓰고, 없으면 규칙 기반 추출기를 쓴다.

## Technical Context

**Language/Version**: TypeScript 5.9 (frontend·backend), Node.js 20 LTS
**Primary Dependencies**:
- Frontend: Vue 3.5 (Composition API) · Vite 5 · Pinia 2 · vue-router 4 · vue-tsc 2
- Backend: **Express 5** (Intent-Plan은 4.x → [R-01](./research.md#r-01-express-5-채택)) · mysql2 3 · zod 4 · jsonwebtoken 9 · bcryptjs 3 · node-cron 4 · tsx
- 품질: ESLint 9 + typescript-eslint (+eslint-plugin-vue) · Prettier 3

**Storage**: MariaDB, `backend/db/schema.mariadb.sql` (테이블 33개 = SD_03 27개 + 보강 3개 + RBAC 3개, 뷰 7개). 접속 정보는 `backend/.env`의 `DB_*` 키를 쓴다. 민감값은 AES-256-GCM으로 암호화한다(SD_03 D6).
**Testing**: 자동 테스트 없음(spec에 요청 없음). 정적 검사(`lint`·`format:check`·`tsc`·`vue-tsc`)와 스토리별 검증([verification.md](./verification.md))으로 대신한다.
**Target Platform**: Linux 서버. 외부 nginx(HTTPS) → 프론트 `:9512` → `/api` → 백엔드 `:9532` → MariaDB. 컨테이너 대안은 `docker-compose.yml`에 있다.
**Project Type**: Web application (frontend + backend)
**Performance Goals**: SC-006 (3분 안에 첫 결과), SC-007 (조회 95%가 3초 이내). 모두 [제안값]이다. SD_01 §11-3에서 비기능 요구는 원천에 없다.
**Constraints**: 아래와 같다.
- SD_02 U1~U7, 특히 게이트를 토스트로 처리하지 않는다.
- SD_03 D1~D6, 특히 유도값은 저장하지 않고 민감값은 마스킹 뷰로만 보여 준다.
- SD_04는 쓰기 소유를 한 모듈로 제한하고, M00은 다른 모듈을 호출하지 않는다.
- WCAG 2.2 AA(SC-009)를 지킨다.
- 문구는 SD_05를 따른다. 청년 화면은 해요체, 그 밖의 화면은 명사형이다.

**Scale/Scope**: UC 9개, 프로세스 6개, 화면 9개(+ 관리 3개, 가입, 권한 없음 안내), 사용자 스토리 7개, FR 47개, 역할 4개, API 50개(+ `/health`), 시드 정책 37건

**설계 미확정 상수** (SD_01 §11-3, SD_02 §14, SD_03 §18, SD_04 §9 #6): 수집 주기, 추출 신뢰도 임계, 검수 표본율·주기, 알림 단계, 동의 유효기간, 비식별 임계, 보존기간. 설계서는 값을 정하지 않았다. 구현에서는 `backend/src/common/constants.ts`와 `COLLECT_CRON`에 **[제안값]**으로 넣었다([R-12](./research.md#r-12-설계-미확정-상수의-처리)). NEEDS CLARIFICATION은 아니지만, 출시 전에 확정해야 한다(P-04).

## Constitution Check

*GATE: Phase 0 전에 통과해야 하고, Phase 1 뒤에 다시 확인한다.*

`.specify/memory/constitution.md`가 **없다**. 그래서 헌장 대신 세 가지를 게이트로 쓴다. 설계 모델의 **불변식**(SD_04 §6-1·§7·§9, SD_03 D1~D6, SD_02 §12 사상 규칙)과 명세의 **출시 차단 기준**(SC-001~005), 그리고 저장소 보안 방침이다.

| # | 게이트 | 근거 | 상태 |
|---|---|---|---|
| C1 | 테이블 쓰기는 소유 모듈만 한다 | SD_04 §2-1 기준 1 | ✅ (2026-12-02 T107·T108로 해소) 예전 예외 2건: `app_user`를 admin 모듈도 쓴다(역할 부여). `match_result.sensitive_snapshot`을 M04가 파기한다(철회). → [A-01](#설계와-다른-점-architecture--data--ui) |
| C2 | `gate_event`·`audit_log`는 M00 서비스로만 쓴다 | SD_04 §7, §9 #2 | ✅ 쓰는 곳은 `m00-trace`뿐이다 |
| C3 | M00은 다른 모듈을 참조하지 않는다 | SD_04 §6-1 | ✅ `m00-trace/service.ts`는 config·common만 import한다 |
| C4 | M08→M05·M02 환류는 비동기 이벤트로 한다 | SD_04 §6·§8 | ✅ **[해소 2026-12-03]** M08→M05는 `rescreen.requested`, M08→M02는 `review.verified`·`review.reextract`·`correction.approved` 이벤트다. M08에 M02 import가 없다. (A-02, T105) |
| C5 | 공급 의존 그래프에 순환이 없다 | SD_04 §6-1 | ✅ 직접 import는 M05→M03·M04, M07→M09(활동 기록), M08→M02, 모두→M00이다. 순환은 없다 |
| C6 | 유도값은 저장하지 않고 한 곳에서만 계산한다 | SD_03 D2·D3 | ✅ D-Day는 조회할 때 계산한다(`dday.ts`와 `v_calendar_dday`가 같은 식). 매칭 가능 여부는 생성 컬럼이다. 마감 원천은 `policy.current_deadline` 하나로 통일했다(F-11) |
| C7 | 모든 게이트는 버튼을 하나 이상 잠그고 이유를 붙인다 | SD_02 §12 규칙 1·2 | ✅ `GateBlock`(C2) + `LockedAction`(C4). 전역 장애 배너(§13)는 없다 → P-11 |
| C8 | 해제 주체가 다른 역할이면 «요청»만 둔다 | SD_02 U4 | ✅ S0에 G1 직접 해제 수단이 없다. `[검수 요청 보내기]`는 `POST /reviews/request` |
| C9 | 게이트 우회 0건 | SC-001 | ✅ 서버가 차단한다(`GATE_G2`, `GATE_G3`, `REASON_REQUIRED`, G4 대기). verification.md 참조 |
| C10 | 동의 없는 수집, 철회·만료 후 민감값 잔존 0건 | SC-002 | ✅ (2026-12-02 T106로 해소) 철회 즉시 파기 + 매일 03:00 만료 파기 잡 |
| C11 | 제휴 데이터에 개인 식별값·임계 미달 수치 0건 | SC-003, SD_04 M05→M09 비식별 투영 | ✅ `demand_aggregate`·`user_activity`에 사용자 FK가 없다. 임계 미달 행에는 수치 필드가 없다 |
| C12 | 미검증 기반 결과에 '검증 필요' 표시 누락 0건 | SC-004, SD_03 §15-1 BR-MAT-02 | ✅ `v_match_with_verification.badge` |
| C13 | 운영자 화면 전체 로그인 필수 | FR-003 (F-07 결정) | ✅ (2026-12-02 T104로 해소) 운영 지표를 `/dashboard/ops`로 분리 |
| C14 | 비밀값이 코드·문서에 없을 것 | 저장소 방침 | ⚠️ `Intent-Plan.md`·`Intent-Plan-backup.md`에 평문 접속정보가 있다(커밋 843d16c). 팀 결정을 기다린다 → P-03 |

**판정**: 차단 사유는 없다. ⚠️ 6건(C1, C4, C10, C13, C14 + D-01)은 아래 '설계와 다른 점'과 '명세와 다른 점'에 근거를 적었고, 후속 작업(P-xx)으로 넘긴다. 이미 동작하는 구현의 예외라서 설계 단계 게이트를 멈출 사유는 아니다. 다만 **C10과 C13은 SC-002와 FR-003에 걸리므로 출시 전에 해소해야 한다.**

## 설계 기준선과 추적성

### 1. UC → 프로세스 → 화면 → 모듈 → 테이블 → API

SD_01 §1-3·§11-1, SD_02 §2-1, SD_03 §14, SD_04 §3·§8을 하나로 합친 표다. 맨 오른쪽 열이 실제 구현이다.

| UC | 우선 | 프로세스 (IPO) | 화면 | 모듈 (아키타입) | 쓰기 소유 테이블 | 구현 API (대표) | 스토리 |
|---|:--:|---|:--:|---|---|---|:--:|
| UC1 공고 수집·DB 반영 | High | P0 0.1~0.3·0.7 | S0 | M01 (IN) | data_source, policy, announcement_doc, deadline_history, *collection_run* | 배치 `collect.job` · `GET /policies` · `GET /collection/dashboard` | US2 |
| UC2 자격요건 추출 | High | P0 0.4~0.6 | S0 | M02 (GE) | eligibility_ruleset, eligibility_rule | `POST /rulesets/compose` · `GET /rulesets/{id}` | US2 |
| UC3 프로필 | High | P1 1.1~1.2 | S1 | M03 (IN) | app_user, user_profile | `POST /profiles` · `PATCH/GET /profiles/me` · `/auth/*` | US1 |
| UC4 마이데이터·동의 | High | P1 1.3~1.6 | S2 | M04 (IN) | mydata_consent(_scope), mydata_value, consent_access_log | `POST /consents` · `GET /mydata` · `DELETE /consents/{id}` · `POST /consents/fallback` | US5 |
| UC5 혜택 스크리닝 | High | P2 2.1~2.3·2.5 | S3 | M05 (RV) | match_result | `POST /matches/screen` · `GET /matches` · `GET /matches/{id}/evidence` | US1 |
| UC6 쉬운 해설 | Medium | P2 2.4 | S4 | M06 (GE) | policy_explanation, explanation_checklist_item | `POST /explanations/compose` · `GET /explanations/policy/{id}` | US6 |
| UC7 캘린더·알림 | High | P3 3.1~3.4 | S5 | M07 (EX) | calendar_event, notification_schedule, *user_notice* | `POST/GET /events` · `POST /events/dispatch` · `GET /notices` | US4 |
| UC8 검수·환류 | Medium → **P1 상향** | P4 4.1~4.5 | S6 | M08 (RV) | review_task, review_verdict, correction_rule | `POST /reviews/verdict` · `POST /gates/G1/clear` · `POST /corrections/*` | US3 |
| UC9 제휴 집계·중개 | Medium | P5 5.1~5.5 | S7 | M09 (EX) | partner, partnership_request, demand_aggregate, campaign, performance_metric, *user_activity* | `POST /partnership-requests` · `POST /aggregates/export` · `GET /reports` | US7 |
| (공통) 게이트·감사 | — | G0~G5 | C2 (전 화면) | M00 (EV) | gate_event, audit_log | `GET /gates` · `GET /trace/{type}/{id}` · `GET /audit` | 전체 |
| (보강) 인증·RBAC | — | UC3 사전조건 (F-14) | HOME, 관리 | M03 + admin | *rbac_role·rbac_permission·rbac_role_permission* | `/auth/*` · `/admin/*` | FR-001·002 |

*기울임* 표시 테이블은 SD_03에 없고 design-review 보강(F-08·F-10·F-13)과 RBAC로 추가했다. UC8을 P1로 올린 근거는 SD_01 §3-3이다. G1을 해제하는 경로가 UC8뿐이기 때문이다.

### 2. 포함·확장 관계 (UC_00 §3) → 구현 방식

| 관계 | 의미 | 구현 |
|---|---|---|
| UC1 «include» UC2 | 수집하면 항상 추출한다 | M01이 `collect.completed` 이벤트를 보내면 M02가 받아서 룰셋을 만든다 |
| UC5 «include» UC7 | 정책을 고르면 캘린더에 등록한다 | S3 [캘린더에 담기] → `POST /events` (사용자가 명시적으로 고를 때) |
| UC5 «extend» UC6 | 요청하면 해설을 만든다 | S3 → S4 `POST /explanations/compose` |
| UC8 «extend» UC5 | 오매칭을 보정하면 다시 스크리닝한다 | 보정을 승인하면 `rescreen.requested` 이벤트가 나가고 M05 `rescreen.ts`가 받는다 |

### 3. 프로세스 간 인계 계약 (SD_01 §9) → 구현

| 인계 | 산출물 | 구현 경로 | 만료·무효 조건 구현 |
|---|---|---|---|
| P0 → P2 | 정형 룰셋 | `eligibility_ruleset`(is_current) + `eligibility_rule` → M05 `screenableRulesets()`('보류' 제외) | 수정 공고를 반영하면 새 version이 생기고, 이전 version은 `is_current=FALSE`가 된다. `current_key` UNIQUE가 정책당 현행 하나를 보장한다 |
| P0 → P3 | 마감 변동 이벤트 | M01이 `deadline_history`에 추가하고 `deadline.changed`를 보내면 M07이 일정·알림을 갱신하고 통지한다 | 조기 마감이나 지난 날짜면 남은 알림을 취소한다 |
| P1 → P2 | 매칭 데이터 | M05가 M03 `getProfile`과 M04 `mydataForScreening`(동의 범위 안의 값만)을 읽는다 | 철회하면 값과 `sensitive_snapshot`을 파기하고 재스크리닝한다. **만료 처리는 없다(D-07)** |
| P2 → P3 | 선택 정책·일정 | `calendar_event`(match_id) — 서류준비·신청마감 | 정책 마감·취소 시 `notification_schedule`를 '취소'로 바꾼다 |
| P2 → P4 | 미검증 매칭 결과 | M05 `matches.created` → M08 `queue.ts`가 표본을 적재한다. M02 `ruleset.composed` → M08이 미검증 큐에 적재한다 | 검수 판정이 '완료'되면 해소된다 |
| P4 → P2 | 보정 규칙 | `correction_rule` 승인 → `rescreen.requested` | G4 대기 중에는 반영하지 않는다 |
| 전체 → P5 | 비식별 활동 | `user_activity`(지역·연령대·고용형태, 사용자 ID 없음) → `demand_aggregate` | 임계 미달이면 G5로 제공을 거부하고, 재평가로 해제한다 |

이벤트 버스: `backend/src/common/events.ts`(프로세스 내부, `setImmediate`). 이벤트는 `collect.completed`, `ruleset.composed`, `ruleset.verified`, `deadline.changed`, `matches.created`, `rescreen.requested`, `consent.expired`(M04→M07, T106)다.

### 4. 게이트 맵 (SD_01 §10 × SD_02 §12 × SD_03 §13 × 구현)

| 게이트 | 프로세스 위치 | 데이터 근거 (SD_03) | 화면·잠금 (SD_02) | 해제 주체 | 구현 (발생 → 해제) |
|:--:|---|---|---|---|---|
| G0 | P0 0.2 | 출처 응답 실패 | S0 차단 블록 | 스케줄러(다음 주기) | M01이 재시도를 다 쓰면 `recordGate('G0','source')`. 다음 주기에 성공하면 `clearGate`. *대상을 policy가 아니라 source로 바꿨다(F-09)* |
| G1 | P0 0.5 | ruleset `보류` | S0 차단 + S3 '검증 필요' 배지 | 행정 전문가 | M02가 '보류'로 만들 때 발생 → M08 '적합' 판정 → M02 `markVerified` → 해제 |
| G2 | P1 1.1 | `matchable_flag=false` | S1 [저장]·[다음] 잠금, [해당 항목으로 이동] | 사용자 | `POST /profiles`가 422 `GATE_G2`를 반환한다. 4항목을 채우면 해제된다 |
| G3 | P1 1.4 | 동의 항목 0개 | S2 [전송요구] 잠금 + 폴백 [프로필만으로 계속] | 사용자 | `POST /consents`가 422 `GATE_G3`를 반환한다. 우회는 `/consents/fallback`. *[전체 동의하고 연동] 버튼은 없앴다(F-16, SD_05 우선)* |
| G4 | P4 4.4 | `approval_status='대기'` AND 영향 정책 2개 이상 | S6 [보정 반영·재스크리닝] 잠금 | 행정 전문가(재검토) | M08 `createCorrection`에서 발생 → `POST /corrections/{id}/approve`로 해제 |
| G5 | P5 5.2 | `below_threshold=true` | S7 세그먼트 수치 숨김, [해당 세그먼트 제외] | 집계 엔진(표본이 쌓이면) | M09 `aggregate`에서 발생 → `POST /aggregates/reevaluate`로 해제. *S7 예시의 수치 표시는 따르지 않았다(F-16, BR-BIZ-01)* |

### 5. UI 원칙·컴포넌트 (SD_02 §1·§3) → 구현

| SD_02 | 구현 | 비고 |
|---|---|---|
| C1 진행 레일 (U7) | `components/ProgressRail.vue` | 청년 여정 S1→S2→S3→S5 |
| C2 게이트 차단 블록 (U1·U4·U5) | `components/GateBlock.vue` | 사유·해제 주체·다음 행동. 차단과 폴백을 모양과 문구로 구분한다 |
| C3 검증 상태 배지 (U2) | `components/VerifyBadge.vue` | 검증됨 / 검증 필요 |
| C4 비활성 버튼 (U1) | `components/LockedAction.vue` | 사유를 hover가 아니라 **항상** 표시한다(SD_05 우선, F-16) |
| C5 출처 드로어 (U6) | `components/EvidenceDrawer.vue` | `GET /matches/{id}/evidence` |
| C6 요청 보내기 (U4) | S0 화면 안의 액션 (`CollectionMonitorView`) | 별도 컴포넌트로 분리하지 않았다 |
| C7 마스킹 표기 (U6) | 서버가 마스킹한 값을 그대로 표시 (`value_band`, `maskEmail`) | 클라이언트는 원문을 받지 않는다 |
| 큐 카운터 (§2-3, FR-045) | S0·S6·S7 상단 | 운영자·전문가·제휴사 화면 |
| 전역 실패 배너 (§13, spec Edge Case '서비스 장애') | `stores/status.ts` + `App.vue` 상단 배너 (T109) | 네트워크 오류·5xx일 때 표시, 30초마다 재확인 |
| 스타일 (SD_05) | `styles/tokens.css`, `base.css` | 해요체·명사형 문구 규칙 |

### 6. DB 원칙 (SD_03 §1) → 구현

| 원칙 | 구현 |
|---|---|
| D1 역추적 안 되는 컬럼 금지 | 설계 외 컬럼은 근거를 주석에 적었다: `current_deadline`(F-11), `sensitive_snapshot`(F-04), `password_hash`·`email_hash`(F-14), `partner_id`(F-06), `promo_consent`(F-05), `birth_ym`(F-14) |
| D2·D3 유도값 비저장, 계산 위치 하나 | D-Day는 조회할 때 계산한다. `matchable_flag`·`response_rate`·`participation_rate`는 생성 컬럼이다 |
| D4 게이트를 1급 엔티티로 | `gate_event`와 `v_open_gate`. `subject_type`에 `source`를 추가했다(F-09) |
| D5 임계·주기 상수는 비워 둔다 | 설계는 비웠다. 구현은 [제안값]으로 채웠다 → R-12, P-04 |
| D6 민감값 암호화 + 마스킹 뷰 | AES-256-GCM과 `v_mydata_masked`. 뷰는 항목별 철회와 유효기간까지 거른다(F-04) |
| §12 근거 역추적 3경로 | 경로 1·3은 `GET /matches/{id}/evidence`, `GET /trace/{type}/{id}`, `GET /reviews/{id}`. 경로 2는 `calendar_event.prev_event_date`와 `deadline_history` |

## Project Structure

### Documentation (this feature)

```text
specs/001-youth-policy-matching/
├── spec.md              # 기능 명세 (Clarifications 3건)
├── design-review.md     # 설계 모델 간 불일치 F-01~F-18
├── plan.md              # 이 문서 — 설계 모델 추적성 + 구현 기준선
├── research.md          # Phase 0 결정 기록 (R-01~R-12)
├── data-model.md        # Phase 1 — SD_03 기준 엔티티·상태 전이·변경점
├── quickstart.md        # Phase 1 — 실행·검증 절차
├── contracts/
│   └── openapi.yaml     # Phase 1 — SD_04 §8 인터페이스 → 실제 라우트
├── tasks.md             # /speckit.tasks 결과 (plan보다 먼저 생성됨)
├── verification.md      # 구현 검증 기록
└── checklists/requirements.md
```

### Source Code (repository root)

```text
backend/src/
├── app.ts, server.ts              # /api 라우터 조립, 이벤트 구독, cron 시작
├── config/ env.ts, db.ts          # zod env 검증, mysql2 pool (q/one/exec/tx)
├── middleware/ auth.ts, error.ts  # JWT Bearer, RBAC requirePerm, 오류 → {error:{code,message,gate}}
├── common/                        # constants([제안값]), crypto, dday, events(버스), http
├── jobs/                          # collect.job (COLLECT_CRON), notify.job (10분)
└── modules/                       # SD_04 모듈과 1:1
    ├── m00-trace/   EV  gate_event·audit_log
    ├── m01-collect/ IN  connectors/(모의 3종) — UC1
    ├── m02-extract/ GE  parser·llm — UC2
    ├── m03-profile/ IN  auth.routes·routes — UC3 (+F-14 인증)
    ├── m04-mydata/  IN  consent·provider(모의)·revoke — UC4
    ├── m05-screening/ RV rules·rescreen·repo — UC5
    ├── m06-explain/ GE  — UC6
    ├── m07-calendar/ EX schedule·google(모의)·notice — UC7
    ├── m08-review/  RV  queue·correction — UC8
    ├── m09-partner/ EX  aggregate·campaign·report·activity — UC9
    ├── admin/       (설계 외) RBAC 관리
    └── dashboard/   (설계 외) HOME 개요
backend/db/ schema.mariadb.sql (ypm_ddl.sql 변환), apply.ts, seed/seed.ts

frontend/src/
├── api/client.ts · stores/(auth, toast) · router/index.ts (meta.perm 가드)
├── components/   # C1~C5 + DdayChip, PolicyCard, BarChart, LoginDialog, AppHeader
├── views/        # HOME, S1 Profile, S2 Mydata, S3 Screening, S4 Explain, S5 Calendar, Signup, Forbidden
│   ├── ops/      # S0 CollectionMonitorView
│   ├── expert/   # S6 ReviewWorkbenchView
│   ├── partner/  # S7 PartnerReportView
│   └── admin/    # User·Role·Audit
└── styles/       # SD_05 토큰

check_project.sh · docker-compose.yml · .gitlab-ci.yml
```

**Structure Decision**: Web application 구조. SD_04의 모듈 10개를 `backend/src/modules/`에 1:1로 대응시켰다. 아키타입별 인터페이스 모양(SD_04 §8)은 `contracts/openapi.yaml`에서 실제 경로와 대응시켰다. 설계에 없는 `admin/`과 `dashboard/`는 F-14(인증 설계 공백)와 HOME 화면 때문에 추가했다.

## 단계 구분 (spec Assumptions: P1 → P2 → P3)

| 단계 | 내용 | 설계 근거 | 상태 |
|---|---|---|---|
| 기반 | 스키마 변환(F-17), RBAC·인증(F-14), M00 게이트·감사 | SD_03, SD_04 §7 | 완료 |
| P1 | US2 (P0) → US3 (P4, G1 해제 경로) → US1 (P1·P2) → US5 (P1 연동) → US4 (P3) | SD_01 공급 순서: M01·M03·M04 → M02 → M05 → M07·M08 | 완료 |
| P2 | US6 (P2 2.4) | UC5 «extend» UC6 | 완료. Claude API는 키를 설정할 때만 동작 |
| P3 | US7 (P5) | 활동 데이터가 쌓인 뒤에 의미가 있다 | 완료 |

## 설계와 다른 점 (Architecture / Data / UI)

| ID | 설계 | 구현 | 영향·처리 |
|---|---|---|---|
| A-01 | SD_04 §3: `app_user` 쓰기는 M03, `match_result` 쓰기는 M05만 | admin 모듈이 `app_user.role·is_active·partner_id`를 쓴다. M04 `revoke.ts`가 `match_result.sensitive_snapshot=NULL`로 바꾼다 | 둘 다 다른 모듈이 맡아야 하는 정당한 행위다(역할 부여는 운영자, 즉시 파기는 FR-018). 각각 M03·M05가 노출하는 함수를 거치도록 고치거나, SD_04 §9에 예외로 등재한다 → **P-09** |
| A-02 | SD_04 §6·§8: M08→M02는 비동기 환류 이벤트 | **[해소 2026-12-03]** 이벤트로 전환(T105). 이전에는 M08 `service.ts`·`correction.ts`가 M02의 `markVerified`·`composeRuleset`·`applyCorrection`을 직접 호출했다 | 쓰기 소유(M02)는 지켜진다. 하지만 판정 트랜잭션과 룰셋 전이가 결합돼 있어, M02가 실패하면 판정도 실패한다. 이벤트(`review.verdict`)로 바꿀지 결정한다 → **P-10** |
| A-03 | SD_04 §9 #4: M08이 미검증 큐를 **폴링**해 적재 | 이벤트 구독(`ruleset.composed`, `matches.created`)으로 적재 | 쓰기 소유는 같고 지연이 없다. 설계 의도를 충족한다 |
| A-04 | SD_04 §8: `POST /policies/import`, `POST /gates/{code}`, `POST /notifications`, `GET /profiles/{id}`, `GET /explanations/{id}` | 외부로 노출하지 않거나 형태를 바꿨다 | import는 FR-013(수동 수집 금지)으로, 게이트 발생은 M00 내부 서비스로만 둔다. 나머지는 `/profiles/me`, `/explanations/policy/{id}`, 배치 `notify.job`으로 대체했다. contracts 참조 |
| A-05 | SD_03 §15-1: 트리거 3종(BR-MYD-01, BR-CAL-02, G1 해제) | 소유 모듈의 서비스 로직(M04, M07, M02) | MariaDB 제약과 C2를 지키기 위해서다. Complexity Tracking 참조 |
| A-06 | SD_03 §5: `rule_type`은 나이·소득·거주 3종 | 6종(+가구원수·고용형태·주거형태) | F-02 |
| A-07 | SD_03 §7: `fit_result`는 적합·부적합 | + `조건미확인` | F-03, FR-019 |
| A-08 | SD_02 §6: S2 동의 기본값 선택, [전체 동의하고 연동] | 기본값 모두 해제, 항목별 동의만 | F-16, SD_05, FR-015 |
| A-09 | UC_01 화면설계: 로그인 전 S0-1 열람 | 운영자 로그인 필수 | F-07 결정. 단, 공개 HOME API가 일부를 노출한다(D-03) |

## 명세와 다른 점 (Spec Deviations)

| ID | 명세 | 구현 | 영향·처리 |
|---|---|---|---|
| D-01 | FR-021: 신뢰도를 통과하면 **검증됨**, 미달이지만 판정할 수 있으면 **검증 필요** | **[해소 2026-12-03]** 코드를 명세에 맞췄다(T102 (A)·T103). 이전에는 통과하면 **검증필요**, 미달이면 **보류**였고 '검증됨'은 전문가 판정으로만 생겼다 | SD_01 G1("신뢰도 충족 + 필수 완비"가 통과 조건)과 SD_03 §2-3("미검증 큐 = 보류")에 더 가깝다. 하지만 Clarification 결정 1과 다르고, 판정 가능한 저신뢰 건이 매칭에서 빠진다 → **P-02** |
| D-02 | Intent-Plan: Express 4.x | Express 5.x | R-01 |
| D-03 | FR-003: 비운영자에게 수집·장애 정보를 보여 주지 않는다 | 공개 `/dashboard/overview`가 `gates`, `review_pending`, `lastRun`, `collection.failed`를 반환한다 | C13 → **P-01** |
| D-04 | FR-027: Google·Apple 캘린더 | Google은 모의 구현(25% 실패 주입), Apple은 항상 실패해 인앱으로 대체 | 실제 연동은 OAuth 앱 등록 뒤 |
| D-05 | 외부 액터 연계 | 모의 커넥터·모의 사업자 | 어댑터 인터페이스는 고정했다(R-07) |
| D-06 | FR-039 푸시 발송 | 수신 동의 플래그와 캠페인 집계만 있다 | 출시 전에 채널을 정한다 |
| D-07 | Edge Case: 동의가 만료되면 파기한다 | **[해소 2026-12-02]** `consent-expiry.job.ts`가 매일 03:00 `expireDue()`로 파기, 재스크리닝·재동의 안내 | C10 → P-08 |
| D-08 | 운영 설정을 재배포 없이 바꿀 수 있어야 한다 | **[해소 2026-12-02]** `app_setting` + `/admin/settings` 화면, 저장 즉시 적용(감사 기록). 값 확정은 T111 | P-04 |

## 후속 작업

| ID | 내용 | 근거 | 출시 차단 |
|---|---|---|:--:|
| P-01 | **[해소 2026-12-02]** `/dashboard/overview`를 공개 지표와 운영 지표로 나누고, 운영 지표는 `collection:monitor`로 막는다 | D-03, FR-003 | ✅ |
| P-02 | **[해소 2026-12-03]** FR-021과 추출 상태 전이를 하나로 맞춘다 → 코드를 명세에 맞춤(T102 (A)) | D-01 | ✅ |
| P-03 | `Intent-Plan*.md` 평문 접속정보 처리: 비밀번호 변경, push 전 기록 재작성 | C14 | ✅ |
| P-04 | **[이전 완료 2026-12-02, 값 확정은 T111 대기]** 설계 미확정 상수 확정, 그리고 설정 테이블이나 env로 이전 | SD_01 §11-3, D-08 | ✅ |
| P-05 | **[이미지 검증 2026-12-02, GitLab 파이프라인은 미실행]** Docker 이미지 빌드·CI 실행 검증 | verification.md | |
| P-06 | **[수정안 작성 2026-12-02: design-followup.md, 원본 반영은 담당자 승인 후]** 설계서 후속 수정(F-01·F-04·F-07 등)과 A-01~A-09 반영 | design-review.md | |
| P-07 | 게이트(SC-001~005) API 회귀 테스트 도입 | 수동 검증만 있음 | |
| P-08 | **[해소 2026-12-02]** 동의 만료 파기 잡: `valid_until < CURDATE()`를 `revoke.ts` 경로로 처리하고 재동의를 안내한다 | D-07, SC-002 | ✅ |
| P-09 | **[해소 2026-12-02]** 쓰기 소유 예외 2건 정리(소유 모듈 함수 경유 또는 SD_04 예외 등재) | A-01 | |
| P-10 | **[해소 2026-12-03]** M08→M02 동기 호출을 이벤트로 전환(T105) | A-02 | |
| P-11 | **[해소 2026-12-02]** 전역 장애 배너: `/api/health` 실패나 5xx가 오면 상단 배너를 띄우고, 입력 중인 값과 진행 위치를 유지한다 | SD_02 §13, spec Edge Case | |

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| DDL 트리거 3종을 서비스 로직으로 이관 (A-05) | MariaDB 트리거의 같은 테이블 갱신 제한. 게이트·감사는 M00을 거쳐야 한다(C2) | 트리거로 두면 `gate_event`를 M00 밖에서 쓰게 된다 |
| 부분 UNIQUE → 생성 컬럼 `current_key` | MariaDB에는 부분 인덱스가 없다 | 앱에서만 막으면 경합 때 현행 룰셋이 둘 생길 수 있다 |
| 설계 외 테이블 6개 | F-08(수집 실행), F-10(활동), F-13(통지), F-14(RBAC) | 없으면 해당 FR을 저장할 곳이 없다 |
| 설계 외 모듈 2개(admin, dashboard) | 역할 4개의 권한 관리, HOME 화면 | M03에 넣으면 사용자 본인 기능과 운영자 기능이 한 모듈에 섞인다 |
