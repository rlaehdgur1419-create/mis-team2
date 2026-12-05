# Implementation Plan: 청년정책매칭플랫폼 2차 개선

**Branch**: `002-youth-policy-r2` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)
**Input**:
- 명세: `specs/002-youth-policy-r2/spec.md` (FR-201~FR-214, NR-01~NR-23)
- 요구사항 원문: `design/2차 요구사항.md` (R2-1~R2-14, 반영 결과·결정 기록)
- 1차 산출물: `specs/001-youth-policy-matching/` (plan·research·data-model·contracts·verification)
- 코드 기준선: `001-youth-policy-matching` 브랜치 `8e9cebf` (원격 반영 완료)

> **작성 시점 주의**: R2 14개 중 11개는 이미 구현·배포되어 있다. 이 계획은 (1) **남은 작업 4건**을 어떻게 끝낼지, (2) 이미 구현된 2차 기능과 1차 기능이 **깨지지 않음을 어떻게 확인할지**, (3) **테이블을 바꿀 때 데이터를 어떻게 지킬지**를 정한다. 새로 짓지 않고 있는 코드와 테이블을 고쳐 쓴다.
> **비밀값 미기재**: DB 호스트·포트·계정·비밀번호, JWT·암호화 키, 관리자 비밀번호는 어떤 산출물에도 쓰지 않는다. 값은 `backend/.env`(gitignore)에만 있다. DB 이름 `ABC9pioneer12`는 배포 조건으로 받은 값이라 적는다.

## Summary

1차 서비스(https://p12.sumzip.com)를 사용자 의견 14건(R2-1~R2-14)에 따라 고친다. 소득 기준 매칭(R2-9·11·12·13·14), 막힘없는 링크(R2-1·3·5·6), 읽기 쉬운 화면(R2-2·4·10), 보안·역할별 노출(R2-7·8)이다.

**남은 작업**은 네 갈래다.

| # | 작업 | R2 / FR | 성격 | 테이블 변경 |
|---|---|---|---|---|
| W1 | 원문 링크 오류 재현·기록, 링크 3개 방어, 해설 404 안내, 전수 확인 스크립트 | R2-6 / FR-206c·d·e | 버그 | 없음 |
| W2 | 다크 모드 토큰 교체(주 버튼 글자 대비 2.28 → 8.21 포함), 테두리 규칙, 하드코딩 색 정리, 스타일가이드 반영 | R2-10 / FR-210a~e | 화면 | 없음 |
| W3 | 결과 카드·근거 드로어에 소득분위 안내 버튼 | R2-11 / FR-211a | 화면 | 없음 |
| W4 | 소득 제약 경고창 브라우저 확인 기록 | R2-14 / FR-214g | 확인 | 없음 |

그 밖에 **문서 갱신**(1차 명세 FR-021 등, SD_02·SD_05)과 **배포·비회귀 확인**(NR-01~NR-23)을 한다.

## Technical Context

**Language/Version**: TypeScript 5.9 (frontend·backend), Node.js 20 LTS — 1차와 같음
**Primary Dependencies**: 1차와 같음. Frontend Vue 3.5 · Vite 5 · Pinia 2 · vue-router 4. Backend Express 5 · mysql2 3 · zod 4. **새 의존성 없음.**
**Storage**: MariaDB `ABC9pioneer12`. 스키마 원본 `backend/db/schema.mariadb.sql`, 적용 `backend/db/apply.ts`(멱등). 2차로 테이블 1개(`self_income`)와 열 1개(`mydata_value.value_source`)가 더해져 **이미 운영에 반영**됐다. 남은 작업에는 스키마 변경이 없다([data-model.md](./data-model.md)).
**Testing**: 자동 테스트 없음(1차와 같음). 정적 검사(`lint`·`typecheck`) + 작은 확인 스크립트 2개(원문 링크 전수, 다크 토큰 대비) + 수동 확인 절차([quickstart.md](./quickstart.md)). 결과는 `verification.md`에 남긴다.
**Target Platform**: 1차와 같음. `https://p12.sumzip.com` → 외부 nginx(HTTPS) → 프론트 `:9512`(vite preview, `frontend/dist`) → `/api` → 백엔드 `:9532` → MariaDB `ABC9pioneer12`. 배포 명령 `./check_project.sh restart`.
**Project Type**: Web application (frontend + backend)
**Performance Goals**: SC-207 연소득 저장 후 결과 표시 3초 이내(R-206에서 유지 결정). 1차 SC-007 유지.
**Constraints**:
- FR-017: 2차로 더한 모든 화면·응답에서 민감값은 구간·마스킹만(SC-203).
- WCAG 2.2 AA(1차 SC-009): 글자 4.5:1, UI 요소 3:1. 다크 모드 단계 간 1.2:1(R-206).
- 1차 설계 불변식(SD_04 쓰기 소유, M00 경유 감사, SD_03 유도값 비저장) 유지.
- 운영 DB에 `--reset`·시드 금지(R-205).
**Scale/Scope**: R2 14건, 2차 FR 14묶음(세부 76개), 비회귀 조건 23개, 남은 작업 4건. 수정 예상 파일 약 20개(대부분 프론트), 새 파일 2개(확인 스크립트).

**NEEDS CLARIFICATION**: 없음. 명세의 [제안값] 4건은 [R-206](./research.md#r-206-제안값-확정)에서 정했다(연소득 상한은 이미 코드에 있는 100억 원).

## Constitution Check

*GATE: Phase 0 전에 통과해야 하고, Phase 1 뒤에 다시 확인한다.*

`.specify/memory/constitution.md`가 **없다**(1차와 같음). 1차 게이트 C1~C14를 이어 쓰고, 2차에서 생긴 위험에 맞춰 C15~C19를 더한다.

| # | 게이트 | 근거 | Phase 0 전 | Phase 1 후 |
|---|---|---|---|---|
| C1 | 테이블 쓰기는 소유 모듈만 | SD_04 §2-1 | ✅ `self_income`·`mydata_value`는 M04만 쓴다 | ✅ 남은 작업은 쓰기 없음 |
| C2 | `gate_event`·`audit_log`는 M00으로만 | SD_04 §7 | ✅ 연소득 입력·삭제·연동 감사는 `audit()` 경유 | ✅ |
| C6 | 유도값 비저장, 한 곳에서 계산 | SD_03 D2·D3 | ✅ 소득분위·소득 단계(①~④)는 저장하지 않고 계산 | ⚠️ 기준 중위소득표가 백엔드·프론트 두 곳 → 일치 확인 절차로 관리, 통합은 P-205 |
| C10 | 동의 없는 수집, 철회 후 잔존 0건 | SC-002 | ✅ 연동 버튼을 눌러야만 동의 생성. 직접 입력 삭제 시 연동값 파기 | ✅ NR-04·NR-07로 확인 |
| C12 | 미검증 결과의 '검증 필요' 누락 0건 | SC-004 | **변경**: R2-7로 측정 대상을 관리자·운영·검수 화면으로 한정(spec '1차 명세 변경 사항'). 일반 사용자 화면은 '검증됨'만 표시(FR-207c) | ✅ |
| C14 | 비밀값이 코드·문서에 없음 | 저장소 방침 | ✅ 관리자 비밀번호는 `.env`의 `SEED_ADMIN_PASSWORD`만. 화면 파일 검색 0건(2026-12-05) | ✅ 산출물에 비밀값 없음 |
| C15 | **민감값은 구간·마스킹만** (2차 화면 전부) | FR-017, SC-203 | ✅ 응답에 정확한 분위·금액 필드 없음([contracts](./contracts/openapi-r2.yaml)) | ✅ W3도 구간만 넘김 |
| C16 | **기존 데이터 보존** — 멱등 구문만, 운영 DB `--reset`·시드 금지, 적용 전 백업 | 사용자 지시, R-205 | ✅ 지금까지 변경은 `IF NOT EXISTS`·`DEFAULT` | ✅ 남은 작업은 스키마 변경 없음 |
| C17 | **1차 비회귀** NR-01~NR-23 전부 통과 | SC-201 | — | 배포 전 확인(W6) |
| C18 | **링크 오류 0건** (원문·신청) | SC-205 | ❌ R2-6 재요청 미해결 | W1 후 확인 |
| C19 | **다크 모드 대비 기준 충족** | SC-210 | ❌ 단계 1.09·1.11, 테두리 1.33, 주 버튼 글자 2.28 | W2 후 확인 |

C3~C5, C7~C9, C11, C13은 2차가 닿지 않아 1차 판정(✅)을 유지한다.

**판정**: 진행 가능. ❌ C18·C19는 이 계획이 고칠 대상(W1·W2)이라 설계를 멈출 사유가 아니다. 단 **C17·C18·C19는 2차 배포 차단 기준**이다. ⚠️ C6은 후속(P-205)으로 넘긴다.

## 설계 기준선과 추적성

### 1. R2 → FR → 코드 → 테이블 → API

| R2 | FR | 주요 코드 (수정 대상은 **굵게**) | 테이블 | API | 상태 |
|---|---|---|---|---|---|
| R2-1 | FR-201 | `views/HomeView.vue`, `dashboard/routes.ts` | — | GET /dashboard/overview | 구현됨 |
| R2-2 | FR-202 | `views/CalendarView.vue` | — (`ypm.calView`) | GET /events | 구현됨 |
| R2-3 | FR-203 | `views/ExplainView.vue`, `m06-explain/service.ts` | `policy_explanation` | GET /explanations/policy/{id} | 구현됨 |
| R2-4 | FR-204 | `components/DdayChip.vue` | `deadline_history` | (기존) | 구현됨 |
| R2-5 | FR-205 | `m01-collect/connectors/catalog.ts`(`applyUrlOf`, `AGENCY_HOME`), `m01-collect/service.ts`, `db/seed/seed.ts` | `policy.apply_url` | (해설·근거 응답) | 구현됨 |
| R2-6 | FR-206 | `m01-collect/original.ts`, **`m06-explain/service.ts`**, **`views/ExplainView.vue`**, **`backend/scripts/check-original-links.ts`(새)** | — | GET /announcements/{docId}/original, 해설 `original.available`(새 필드) | **W1** |
| R2-7 | FR-207 | `components/VerifyBadge.vue`, `PolicyCard.vue`, `EvidenceDrawer.vue` | — | — | 구현됨(기준 3 제외 결정) |
| R2-8 | FR-208 | `components/LoginDialog.vue`, `db/seed/seed.ts`, `README.md` | `app_user`(해시만) | POST /auth/login | 구현됨 |
| R2-9 | FR-209 | `views/MydataConsentView.vue`, `m04-mydata/provider.ts` | `mydata_value` | GET /mydata | 구현됨 |
| R2-10 | FR-210 | **`styles/tokens.css`**, **`styles/base.css`**, 하드코딩 색 있는 화면 9개, **`design/SD_05_…html`**, **`frontend/scripts/check-contrast.mjs`(새)** | — (`ypm.theme`) | — | **W2** |
| R2-11 | FR-211 | `components/IncomeGuide.vue`, `data/medianIncome.ts`, **`components/PolicyCard.vue`**, **`components/EvidenceDrawer.vue`**, **`views/ScreeningView.vue`** | — | (GET /matches, GET /mydata 재사용) | 구현됨 + **W3** |
| R2-12 | FR-212 | `m04-mydata/selfIncome.ts`, `routes.ts`, `common/medianIncome.ts` | **`self_income`(새)** | PUT·DELETE /mydata/self-income | 구현됨 |
| R2-13 | FR-213 | `selfIncome.ts`의 `linkSelfIncome()` | **`mydata_value.value_source`(새 열)** | POST /mydata/self-income/link | 구현됨 |
| R2-14 | FR-214 | `m05-screening/service.ts`·`incomeLimit.ts`, `m06-explain/service.ts`, `components/ApplyLink.vue`, `ScreeningView.vue` | — (계산값) | GET /matches, 해설·근거 `incomeLimit` | 구현됨 + **W4** |

### 2. 비회귀 조건 → 확인 수단

NR 표는 [spec.md](./spec.md#비회귀-조건--1차-기능-중-깨지면-안-되는-것-mandatory)에 있다. 확인은 1차 [verification.md](../001-youth-policy-matching/verification.md)의 스토리별 절차를 재사용하고, 2차 변경과 맞닿은 지점부터 본다.

| 남은 작업 | 먼저 볼 NR |
|---|---|
| W1 원문 링크·해설 404 | NR-12(근거 드로어), NR-13(해설 재사용·요약 미제공) |
| W2 다크 모드 | NR-21(차단·우회 구분), NR-23(스타일가이드·모바일) |
| W3 안내 버튼 | NR-06(마스킹), NR-12 |
| W4 경고창 | NR-05(미동의 경로), NR-08(미확인 조건) |
| 배포 전체 | NR-01·NR-02(로그인·운영 화면), NR-04·NR-07(동의·철회), NR-15·NR-16(D-Day·알림) |

## 작업 계획

`/speckit.tasks`에서 세부 작업으로 나눈다. 여기서는 순서·방법·완료 조건만 정한다.

### W0. 준비

- **T2-01** `.gitignore`에 `backup/` 추가(DB 백업 파일 커밋 방지).
- **T2-02** `specs/002-youth-policy-r2/verification.md` 틀 만들기(W1~W4, NR-01~NR-23 칸).
- **T2-03** ~~명세 Edge Case의 연소득 상한 예시를 '100억 원 초과'로 고친다(R-206).~~ 계획 단계에서 반영 완료.

### W1. R2-6 원문 링크 (P1, 배포 차단) — [R-201](./research.md#r-201-r2-6-원문-링크-오류의-원인-조사와-고치는-방법)

| 단계 | 내용 | 파일 |
|---|---|---|
| T2-10 | 보고자에게 정책·화면·기기·시각을 받아 새로고침 후 재현. 결과(재현됨/안 됨, 원인)를 `design/2차 요구사항.md` R2-6에 기록 | 문서 |
| T2-11 | 해설 응답에 `original.available`(=`raw_text` 있음) 추가. 링크 3개(`:143`, `:168`, `:233`)를 `uri && available`일 때만 그리고, 아니면 '원문 없음' 안내 | `m06-explain/service.ts`, `ExplainView.vue` |
| T2-12 | 해설 API 404(`NOT_FOUND`)면 오류 문구 대신 '이 정책은 아직 해설을 준비 중이에요' + 주관 기관 링크 | `ExplainView.vue` |
| T2-13 | 전수 확인 스크립트: DB에서 현재 판본 `doc_id`를 읽어 주어진 도메인의 원문 주소를 모두 열고 200이 아닌 것을 출력(읽기 전용) | `backend/scripts/check-original-links.ts`(새) |

완료 조건: FR-206c·d·e 수용 기준, SC-205. 근거 드로어·검수 화면 원문 링크도 같은 주소인지 확인(FR-206b).

### W2. R2-10 다크 모드 (P2, 배포 차단) — [R-202](./research.md#r-202-r2-10-다크-모드-색-기준값)

| 단계 | 내용 | 파일 |
|---|---|---|
| T2-20 | 다크 토큰 교체: `--bg`·`--surface`·`--surface-2`·`--line`·`--line-strong`·`--fg-3`·`--hold-border`·`--warn-border`, **`--fg-inverse` 다크 값 추가** | `styles/tokens.css` |
| T2-21 | 토큰 쌍 대비 계산 스크립트(기준 미달이면 종료 코드 1) | `frontend/scripts/check-contrast.mjs`(새) |
| T2-22 | 다크 모드에서 카드·입력란·표 테두리를 `--line-strong`으로 | `styles/base.css` |
| T2-23 | 화면 CSS의 직접 쓴 색 19곳 점검: 강조 바탕 위 글자는 `var(--fg-inverse)`, 덮개는 다크에서도 보이게 | `ExplainView`, `MydataConsentView`, `HomeView`, `IncomeGuide`, `EvidenceDrawer`, `ProgressRail`, `GateBlock`, `AppHeader`, `admin/*`, `expert/ReviewWorkbenchView` |
| T2-24 | 대표 화면 6개 브라우저 확인(quickstart §4.2), 결과 기록 | verification |
| T2-25 | SD_05 스타일가이드 다크 색표를 같은 값으로 | `design/SD_05_스타일가이드_청년정책매칭플랫폼.html` |

완료 조건: FR-210a~e, SC-210. 밝은 테마 값은 바뀌지 않아야 한다(밝은 모드로 같은 6개 화면을 한 번 더 본다).

### W3. R2-11 안내 버튼 (P2) — [R-203](./research.md#r-203-r2-11-결과-카드근거-드로어의-소득분위-안내-버튼)

- **T2-30** `ScreeningView.vue`에 `IncomeGuide` 하나를 두고, `PolicyCard.vue`의 소득 조건 카드('내 소득분위 신청 가능'·'소득 조건 제약')에서 이벤트로 연다. `maxDecile`은 카드의 소득 조건, `myBand`는 화면이 가진 내 구간.
- **T2-31** `EvidenceDrawer.vue`의 '소득: N분위 이하' 줄 옆에 같은 버튼.

완료 조건: FR-211a(네 곳 모두 같은 안내 창), NR-06.

### W4. R2-14 경고창 확인 (P1)

- **T2-40** quickstart §4.4의 7가지 조작을 `youth36`으로 실제 브라우저에서 수행하고 기록. 실패하면 `ApplyLink.vue`를 고친다.

완료 조건: FR-214f·g, SC-209.

### W5. 문서 갱신

| 단계 | 문서 | 내용 | 근거 |
|---|---|---|---|
| T2-50 | `specs/001-youth-policy-matching/spec.md` | FR-021, SC-004, US1 시나리오 5, FR-019·020, 프로필·마이데이터 FR을 spec '1차 명세 변경 사항' 표대로 고치고 '2차 명세로 변경됨' 표시 | R2-7·12·13·14 |
| T2-51 | `design/SD_02_UIUX설계서_청년정책매칭플랫폼.md` | 2차 요구사항 §3 표의 SD_02 항목(C3 역할별 노출, S4 카드형, S5 달력, 홈→S4, 로그인 창, 안내 창, 연소득 카드, 제약 영역·경고창) | R2-1~4·7·8·11~14 |
| T2-52 | `design/SD_05_…html` | T2-25와 같음 | R2-10 |
| T2-53 | `design/2차 요구사항.md` | 상태 표·남은 작업 표 갱신(W1~W4 결과) | 전체 |

### W6. 배포와 확인

1. 백업과 행 수 기록(quickstart §1). 스키마 변경이 없어도 한다.
2. 정적 검사 → `./check_project.sh restart` → `status` 전부 200(quickstart §3).
3. W1~W4 확인(quickstart §4), NR-01~NR-23 확인(quickstart §5).
4. 실패하면 이전 커밋으로 코드만 되돌리고 `./check_project.sh restart`. DB는 건드리지 않는다.

**순서**: W0 → W1 → W4 → W3 → W2 → W5 → W6. 배포를 막는 W1·W4를 먼저 끝내고, 화면 전체에 영향을 주는 W2는 다른 화면 수정이 끝난 뒤에 한 번에 확인한다.

## 테이블 변경과 기존 데이터 보존

자세한 내용은 [data-model.md §3](./data-model.md#3-기존-데이터-보존-방법)과 [R-205](./research.md#r-205-테이블-변경과-기존-데이터-보존).

| 변경 | 구문 | 기존 데이터 | 상태 |
|---|---|---|---|
| `self_income` 새 테이블 | `CREATE TABLE IF NOT EXISTS` | 영향 없음 | 운영 반영됨 |
| `mydata_value.value_source` | `ADD COLUMN IF NOT EXISTS … NOT NULL DEFAULT '마이데이터'` | 기존 행 자동으로 '마이데이터', 값·암호문 그대로 | 운영 반영됨 |
| `v_mydata_masked` | `CREATE OR REPLACE VIEW` | 뷰 | 운영 반영됨 |
| `app_user` admin·ops | 비밀번호 해시만 UPDATE | 다른 행·열 그대로 | 운영 반영됨 |
| 남은 작업 | 없음 | — | — |

규칙: 멱등 구문만 → 적용 전 `mysqldump` 백업 → `npx tsx db/apply.ts`(옵션 없음) → 행 수 비교 → 문제가 있으면 코드만 되돌림(새 열·테이블은 남겨도 무해). **운영 DB에서 `apply.ts --reset`, `npm run db:reset`, `./check_project.sh seed` 금지.**

## Project Structure

### Documentation (this feature)

```text
specs/002-youth-policy-r2/
├── spec.md              # 2차 명세 (FR-201~214, NR-01~23, 결정 4건)
├── plan.md              # 이 문서
├── research.md          # Phase 0 결정 R-201~R-207
├── data-model.md        # Phase 1 — 2차 변경 엔티티, 데이터 보존 방법
├── quickstart.md        # Phase 1 — 배포·검증 절차
├── contracts/
│   └── openapi-r2.yaml  # Phase 1 — 1차 계약 대비 변경분 (경로 10개)
├── checklists/requirements.md
├── tasks.md             # /speckit.tasks에서 만듦
└── verification.md      # W6에서 만듦
```

### Source Code (2차에서 닿는 곳)

```text
backend/
├── db/schema.mariadb.sql          # self_income, value_source (반영됨)
├── scripts/check-original-links.ts   # 새 (W1)
└── src/
    ├── common/medianIncome.ts     # 기준 중위소득 (프론트와 일치 유지)
    └── modules/
        ├── m01-collect/ original.ts, connectors/catalog.ts
        ├── m04-mydata/  selfIncome.ts, routes.ts, service.ts
        ├── m05-screening/ service.ts, incomeLimit.ts
        └── m06-explain/ service.ts           # original.available (W1)

frontend/
├── scripts/check-contrast.mjs     # 새 (W2)
└── src/
    ├── styles/ tokens.css, base.css          # W2
    ├── data/medianIncome.ts
    ├── components/ PolicyCard, EvidenceDrawer, IncomeGuide, ApplyLink, VerifyBadge, DdayChip, LoginDialog
    └── views/ ExplainView, ScreeningView, MydataConsentView, CalendarView, HomeView

design/ 2차 요구사항.md, SD_02, SD_05     # W5
```

**Structure Decision**: 1차 구조(SD_04 모듈 1:1)를 그대로 쓴다. 새 모듈·새 화면은 없다. 확인 스크립트 2개만 각 패키지의 `scripts/`에 더한다.

## 위험과 대응

| 위험 | 영향 | 대응 |
|---|---|---|
| R2-6 오류가 재현되지 않음 | 원인 기록(FR-206e)을 못 함 | 재현 시도 조건(정책·기기·시각)과 결과를 그대로 기록하고, 방어 수정(T2-11·12)과 전수 확인(T2-13)으로 SC-205를 판정한다 |
| 다크 토큰 변경이 밝은 테마나 특정 화면을 깨뜨림 | 전 화면 | 다크 블록(`:root[data-theme='dark']`)만 고친다. 밝은 모드 6개 화면 재확인. 문제 시 `tokens.css`만 되돌림 |
| 운영 DB를 실수로 초기화 | 사용자 데이터 손실 | 배포 절차에서 `--reset`·시드 명령을 쓰지 않는다. 매 배포 전 백업 |
| 기준 중위소득 두 곳 불일치 | 계산과 안내 창 구간이 다름 | quickstart §6 확인을 배포 절차에 넣음, 통합은 P-205 |
| 시험 중 테스트 계정 상태 변경 | 다음 시험 결과가 달라짐 | 시험 후 연소득 삭제·동의 원복을 기록 |

## 명세·설계와 다른 점

| ID | 명세·설계 | 계획 | 처리 |
|---|---|---|---|
| D-201 | spec Edge Case: 연소득 상한 예시 1,000억 원 | 100억 원(이미 코드에 있음) | 명세 수정 완료(2026-12-05) |
| D-202 | R2-10 원문: WCAG 2.1 AA | WCAG 2.2 AA (1차 SC-009) | 명세 Assumptions에 이미 기록. 수치 같음 |
| D-203 | SD_03 D2: 유도값은 한 곳에서 계산 | 기준 중위소득표가 백엔드·프론트 두 곳 | 일치 확인 절차로 관리 → P-205 |

## 후속 작업

| ID | 내용 | 근거 | 2차 배포 차단 |
|---|---|---|:--:|
| P-201 | R2-6 원인 확인과 방어 수정 (W1) | C18, SC-205 | ✅ |
| P-202 | 다크 모드 대비 (W2) | C19, SC-210 | ✅ |
| P-203 | 비회귀 NR-01~NR-23 확인 (W6) | C17, SC-201 | ✅ |
| P-204 | 2027-01 기준 중위소득 갱신(백엔드·프론트, 2·3·5·6인 금액 확인) | R2-11·12 비고 | |
| P-205 | 기준 중위소득표 한 곳으로 통합(`GET /api/reference/median-income` 검토) | D-203, R-207 | |
| P-206 | 새 관리자 비밀번호를 조원에게 전달하는 방법 | R2-8 비고 (운영) | |
| P-207 | 게이트·링크 자동 회귀 테스트(브라우저 시험 도구 포함) | 1차 P-07, R-204 | |

## Complexity Tracking

위반 없음. 새 의존성·새 모듈·새 테이블 없이 기존 코드와 토큰을 고친다. 확인 스크립트 2개는 배포 확인을 반복 가능하게 하려는 것으로, 서비스 코드에 포함되지 않는다.
