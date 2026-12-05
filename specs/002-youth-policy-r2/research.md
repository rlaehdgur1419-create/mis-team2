# Research: 청년정책매칭플랫폼 2차 개선

**Feature**: `002-youth-policy-r2` | **Date**: 2026-12-05 | **Plan**: [plan.md](./plan.md)

Phase 0 결정 기록이다. 1차 결정(R-01~R-12)은 [1차 research.md](../001-youth-policy-matching/research.md)에 있고 그대로 유효하다. 2차 결정은 `R-2xx`로 적는다.

조사 근거는 2026-12-05의 코드(`8e9cebf`), 운영 DB `ABC9pioneer12` 읽기 전용 조회, 실제 서비스(https://p12.sumzip.com) 응답 확인이다.

---

## R-201 R2-6 원문 링크 오류의 원인 조사와 고치는 방법

**조사 결과 (2026-12-05)**

| 확인 항목 | 결과 |
|---|---|
| 원문 페이지 `/api/announcements/:docId/original` | 현재 판본이 있는 정책 **42건 전부 200**. 없는 번호(99999)는 404 안내 페이지 |
| 해설 API의 `original.uri` | 현재 판본(`eligibility_ruleset.is_current`)과 `announcement_doc`를 내부 조인해서 만든다. 해설이 열리는 정책이면 `doc_id`가 반드시 있다 |
| 현재 판본이 없는 정책 | **1건**: 정책 37 '계룡 청년 정착 지원(원문 수집 실패)'(시연용 수집 실패 건, 마감일 없음, 캘린더 등록 0건). 해설 API가 404 '정책을 찾을 수 없어요'를 낸다 |
| 배포본 | 실제 서비스의 화면 파일(`index-fireYwyB.js`)이 저장소 빌드와 같다. 백엔드는 2026-12-05 12:23에 시작해서 원문 링크 수정(`0ec27de`, 12-04 18:05)보다 뒤다 |
| 해설 화면 링크 3개 | '원문 공고 파일'만 `v-if="e.original.uri"`로 막혀 있다. '원문 공고 열기'(`ExplainView.vue:168`)와 '원문 파일'(`:233`)은 조건 없이 그린다 |

**판단**: 서버와 현재 배포본에서는 오류가 재현되지 않는다. 보고 시점에 남아 있던 원인 후보는 넷이다.

1. 보고자가 `0ec27de` 반영 전의 화면이나 백엔드를 보고 있었다(배포 전부터 열어 둔 탭, 재시작 전 프로세스). 실제 서비스는 `Cache-Control: no-cache`라 새로고침하면 최신 화면을 받는다.
2. 해설 API가 404를 내는 정책(현재는 37번)의 해설 화면에 들어가 오류 문구를 봤다.
3. 원문이 없는 경우 조건 없는 링크 2개가 `href` 없는 링크로 그려진다(지금 데이터로는 생기지 않지만 수집 실패가 늘면 생긴다).
4. 휴대폰 앱 안 브라우저 등에서 새 창(`target="_blank"`)이 막혔다.

**Decision**: 원인을 하나로 단정하지 않고, **재현 → 기록 → 방어 수정 → 전수 확인** 순서로 진행한다.

- 재현: 보고자에게 정책명·화면·기기·시각을 받아 같은 조건으로 다시 누른다. 결과를 2차 요구사항 문서 R2-6에 기록한다(FR-206e).
- 방어 수정 (원인과 무관하게 한다):
  - 해설 응답에 `original.available`(원문 텍스트가 있는지)을 더하고, 링크 3개 모두 `uri && available`일 때만 그린다. 아니면 '원문 없음' 안내를 보여 준다(FR-206d).
  - 해설 API가 404면 오류 문구 대신 '이 정책은 아직 해설을 준비 중이에요' 안내와 주관 기관 링크를 보여 준다(Edge Case).
  - 화면 파일 캐시: 확인 결과 실제 서비스는 `index.html`과 자산 모두 `Cache-Control: no-cache`라 새로고침하면 최신 화면을 받는다. 바꿀 것은 없다. 다만 배포 전부터 열어 둔 탭은 예전 화면이 메모리에 남으므로, 재현할 때는 새로고침한 뒤 누른다.
- 전수 확인: 원문 링크 확인 스크립트(`backend/scripts/check-original-links.ts`, 새로 만듦)로 배포 후 모든 정책의 원문 주소를 연다. 결과를 verification에 남긴다(FR-206c, SC-205).

**Alternatives considered**:
- 원문 파일(HWP·PDF)을 실제로 내려받게 하기: 모의 커넥터라 원본 파일이 없다. 1차 R2-6 결정(수집한 텍스트를 문서 페이지로 보여 줌)을 유지한다.
- 원문 링크를 같은 창에서 열기: 해설 화면의 체크리스트 진행 상태를 잃는다. 새 창을 유지하되, 막히면 같은 창으로 여는 대체 동작은 넣지 않는다(브라우저 정책 문제라 기록만 한다).

---

## R-202 R2-10 다크 모드 색 기준값

**현재 값 측정 (WCAG 상대 휘도 대비)**

| 쌍 | 현재 | 명세 기준 | 판정 |
|---|---|---|---|
| `--bg` #13120e ↔ `--surface` #1c1b16 | 1.09 | 1.2 이상 (FR-210a [제안값]) | ❌ |
| `--surface` ↔ `--surface-2` #25241e | 1.11 | 1.2 이상 | ❌ |
| `--line` #33312a ↔ `--surface` | 1.33 | 3 이상 (FR-210b) | ❌ |
| `--line-strong` #45433a ↔ `--surface` | 1.74 | 3 이상 | ❌ |
| `--hold-border` #5b5873 ↔ `--surface` | 2.54 | 3 이상 (FR-210c UI 요소) | ❌ |
| **`--fg-inverse` #ffffff ↔ `--accent` #8aa9ff** (주 버튼 글자) | **2.28** | 4.5 이상 | ❌ 새로 찾은 문제 |
| `--fg-3` #a29e92 ↔ `--surface-2` | 5.81 | 4.5 이상 | ✅ |
| `--fg-2` #c9c5b8 ↔ `--surface` | 9.99 | 4.5 이상 | ✅ |

다크 테마가 `--fg-inverse`를 덮어쓰지 않아서, 다크 모드의 주 버튼('신청하러 가기' 등)이 연한 파랑 바탕에 흰 글자로 나온다.

**Decision**: 색은 `frontend/src/styles/tokens.css`의 `:root[data-theme='dark']` 토큰만 고친다. 화면별 CSS는 고치지 않는 것이 원칙이다. 시작값(계산으로 확인함)은 아래와 같다.

| 토큰 | 현재 | 시작값 | 확인한 대비 |
|---|---|---|---|
| `--bg` | #13120e | #080706 | ↔ surface 1.2 이상 (구현 때 측정해 확정) |
| `--surface` | #1c1b16 | #1f1e19 | ↔ surface-2 1.23 |
| `--surface-2` | #25241e | #302e27 | fg-3 5.51, accent 5.95 |
| `--line` | #33312a | #5c594f | ↔ surface 2.38 (장식용 구분선만) |
| `--line-strong` | #45433a | #7f7b6f | ↔ surface 3.95, ↔ surface-2 3.21 |
| `--fg-3` | #a29e92 | #a9a598 | ↔ surface-2 5.51 |
| `--fg-inverse` | (밝은 테마 값 #ffffff 상속) | **#13120e** | ↔ accent 8.21, ↔ accent-hover 11.73 |
| `--hold-border` | #5b5873 | #7d7a99 | ↔ surface 4.16 |
| `--warn-border` | #b54708 | #d9730d | ↔ surface 5.21 |

- 카드·입력란·표의 테두리는 다크 모드에서 `--line-strong`을 쓴다(FR-210b). `--line`은 장식용 구분선에만 남긴다. 이를 위해 `base.css`에 다크 전용 규칙 몇 줄(`.card`, 입력란, `table`)을 더한다.
- 화면 CSS에 직접 쓴 색 19곳(`#fff`, `white`, `rgba(25,24,19,…)` 등)을 점검한다. 강조 바탕 위 글자는 `var(--fg-inverse)`로, 덮개(scrim)는 다크에서도 보이게 바꾼다. 대상은 `ExplainView`, `MydataConsentView`, `HomeView`, `IncomeGuide`, `EvidenceDrawer`, `ProgressRail`, `GateBlock`, `AppHeader`, 관리·검수 화면이다.
- 대비 확인은 토큰 쌍 대비를 계산하는 작은 스크립트(`frontend/scripts/check-contrast.mjs`, 새로 만듦)로 반복 가능하게 하고, 대표 화면 6개는 브라우저에서 눈으로 확인한다.
- SD_05 스타일가이드의 다크 색표를 같은 값으로 고친다(FR-210e).

**Rationale**: 토큰 하나만 바꾸면 전 화면에 같이 적용되고, 밝은 테마는 건드리지 않는다. 1차 SC-009가 WCAG 2.2 AA라서 같은 수치(4.5:1, 3:1)를 쓴다.

**Alternatives considered**:
- 다크 모드에 그림자로 영역 구분: 어두운 바탕에서는 그림자가 거의 보이지 않는다.
- 모든 구분선을 3:1로 올림: 표·목록이 지나치게 밝은 선으로 덮인다. 장식용 구분선은 WCAG 1.4.11 대상이 아니므로 나눈다.

---

## R-203 R2-11 결과 카드·근거 드로어의 소득분위 안내 버튼

**Decision**: 이미 있는 `IncomeGuide.vue`(props: `open`, `myBand`, `maxDecile`)를 그대로 쓴다.

- 결과 카드(`PolicyCard.vue`): 소득 조건이 있는 카드(‘내 소득분위 신청 가능’ 또는 ‘소득 조건 제약’)에 'ⓘ 소득분위 안내' 버튼을 두고, 카드의 소득 조건 분위를 `maxDecile`로 넘긴다.
- 근거 드로어(`EvidenceDrawer.vue`): 조건 목록의 '소득: N분위 이하' 줄 옆에 같은 버튼을 둔다.
- `myBand`는 결과 화면이 이미 받는 내 구간(두 분위 묶음)을 쓴다. 새 API는 만들지 않는다. 결과 목록 응답에 사용자 구간이 없으면 `GET /mydata`의 응답을 재사용한다.

**Alternatives considered**: 카드마다 안내 창을 새로 띄우는 대신 화면에 하나만 두고 내용을 바꾸는 방식이 더 가볍다. 결과 화면(`ScreeningView.vue`)에 안내 창 하나를 두고 카드가 이벤트로 연다.

---

## R-204 R2-14 경고창의 브라우저 확인

**Decision**: 자동 브라우저 시험 도구는 이번에 들이지 않는다. 수동 확인 절차를 [quickstart.md](./quickstart.md) §4에 고정하고, 결과(계정·정책·조작·결과)를 `verification.md`에 남긴다. 시험 계정은 `youth36`(소득 제약 5건), `youth02`(2건)이다.

**Alternatives considered**: Playwright 도입. 1차 P-07(게이트 회귀 테스트)과 함께 별도로 결정할 일이라 이번 범위에서 뺀다.

---

## R-205 테이블 변경과 기존 데이터 보존

**현재 상태**: 2차에서 바뀐 테이블은 이미 운영 DB에 반영되어 있다.

| 변경 | 방식 | 기존 데이터 |
|---|---|---|
| `self_income` 새 테이블 (R2-12) | `CREATE TABLE IF NOT EXISTS` | 새 테이블이라 영향 없음 |
| `mydata_value.value_source` 열 추가 (R2-13) | `ALTER TABLE … ADD COLUMN IF NOT EXISTS … NOT NULL DEFAULT '마이데이터'` | 기존 행은 모두 '마이데이터'로 채워진다. 값·암호문은 바뀌지 않는다 |
| `v_mydata_masked` 뷰에 `value_source` 노출 | `CREATE OR REPLACE VIEW` | 뷰라 데이터 없음 |

**남은 2차 작업에는 테이블 변경이 없다.** R2-6·R2-10·R2-11은 화면과 API 응답만 바꾼다. R2-6의 `original.available`은 기존 `announcement_doc.raw_text`에서 계산한다.

**Decision (앞으로의 규칙)**: 스키마를 바꿀 때는 아래를 지킨다.

1. `backend/db/schema.mariadb.sql`에 **멱등 구문**으로만 더한다: `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS … DEFAULT …`, `CREATE OR REPLACE VIEW`. 열 삭제·이름 변경·형식 축소는 하지 않는다.
2. 적용은 `npx tsx db/apply.ts`(옵션 없음)로만 한다. **`--reset`은 운영 DB에 절대 쓰지 않는다**(모든 YPM 테이블을 지운다).
3. 적용 전에 백업한다: `mysqldump --single-transaction --routines ABC9pioneer12 > backup/ypm-YYYYMMDD-HHMM.sql`. 접속 정보는 `backend/.env`에서 읽고 명령줄·문서에 쓰지 않는다. 백업 파일은 저장소에 커밋하지 않는다.
4. 적용 후 행 수를 비교한다(바꾼 테이블과 `app_user`, `match_result`, `mydata_value`).
5. 되돌리기: 새 열·새 테이블은 남겨 두어도 기존 코드가 무시하므로, 코드만 이전 커밋으로 되돌린다. 데이터 손상이 있을 때만 백업에서 복원한다.

**Alternatives considered**: 마이그레이션 도구(Knex·Prisma 등) 도입. 1차가 SQL 직접 사용(mysql2)으로 정했고, 멱등 스크립트로 충분하다.

---

## R-206 [제안값] 확정

| 항목 | 명세 | 결정 | 근거 |
|---|---|---|---|
| 연소득 입력 상한 | Edge Case, 계획 단계에서 정함 | **100억 원** (이미 코드에 있음: `max(10_000_000_000)`) | 현실 소득 범위를 넉넉히 덮고 오입력(0을 여러 개 더 침)은 막는다. 명세 Edge Case의 예시 '1,000억 원'을 이 값으로 고친다 |
| 다크 모드 단계 간 대비 | FR-210a 1.2:1 | **1.2:1 유지** | R-202 시작값으로 달성 가능함을 계산으로 확인 |
| 연소득 저장 후 결과 표시 | SC-207 3초 | **3초 유지** | 1차 SC-007(조회 3초)과 같은 기준. 재판정은 사용자 1명이라 측정만 한다 |
| '읽기 쉬워졌다' 응답 | SC-213 70% | **70% 유지, 출시 후 측정** | 조원·지인 대상 간단 설문. 배포를 막는 기준이 아니다 |

---

## R-207 기준 중위소득 연간 갱신

**Decision**: 금액이 백엔드(`backend/src/common/medianIncome.ts`)와 프론트(`frontend/src/data/medianIncome.ts`) 두 곳에 있다. 이번 2차에서는 **합치지 않고**, 두 파일 값이 같은지 확인하는 단계를 quickstart에 넣는다. 2027-01 갱신 때 두 곳을 함께 바꾼다.

**Rationale**: 안내 창은 로그인 없이도 열 수 있어야 하는데, 프론트가 API에서 표를 받게 바꾸면 해설 화면 등 여러 곳의 로딩 순서가 바뀐다. 2차 남은 범위에 비해 위험이 크다.

**Alternatives considered**: `GET /api/reference/median-income`으로 한 곳에서 내려주기. 2027-01 갱신 작업 때 다시 검토한다(후속 P-205).
