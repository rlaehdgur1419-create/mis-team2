# Tasks: 청년정책매칭플랫폼 2차 개선

**Input**:
- 계획: [plan.md](./plan.md) — 작업 묶음 W0~W6, 게이트 C15~C19, 후속 P-201~P-207
- 명세: [spec.md](./spec.md) — FR-201~FR-214, NR-01~NR-23
- Phase 1 산출물: [research.md](./research.md)(R-201~R-207), [data-model.md](./data-model.md), [contracts/openapi-r2.yaml](./contracts/openapi-r2.yaml), [quickstart.md](./quickstart.md)
- 요구사항 원문: `design/2차 요구사항.md` (R2-1~R2-14)

**Branch**: `002-youth-policy-r2`
**Tests**: 명세에 테스트·TDD 요청이 없어 **자동 테스트 작업은 만들지 않았다.** 확인 스크립트 2개(원문 링크 전수, 다크 토큰 대비)와 수동 확인 절차(quickstart)로 검증하고, 결과를 `verification.md`에 남긴다.

## 표기

- `[P]`: 병렬로 할 수 있다(다른 파일이고 앞 작업에 의존하지 않는다).
- `[USn]`: 소속 사용자 스토리(spec.md). Setup·Foundational·Polish 단계에는 붙이지 않는다.
- **근거** `‹FR-… · R2-…›`: 작업이 지키는 명세 요구사항과 2차 요구사항 번호. 공통 작업은 지키는 비회귀 조건(NR)이나 계획 게이트(C)를 함께 적는다.
- `✔구현됨`: 기능은 이미 있고 이 작업은 **확인만** 한다. 확인이 실패하면 그 자리에서 고치고 고친 내용을 기록한다.
- 비밀값(DB 접속 정보, 관리자 비밀번호)은 어떤 작업 결과·기록에도 쓰지 않는다. `backend/.env`에서 읽기만 한다.
- 운영 DB(`ABC9pioneer12`)에서 `db/apply.ts --reset`, `npm run db:reset`, `./check_project.sh seed`를 **쓰지 않는다**(plan C16).

## 스토리 → 단계 대응

계획의 순서(W1 → W4 → W3 → W2)를 따라, 배포를 막는 작업이 있는 스토리부터 배치했다. P1 스토리 셋은 우선순위가 같아서 이 순서를 쓴다.

| 단계 | 스토리 | 우선순위 | R2 | 남은 작업 | 확인만 |
|---|---|---|---|---|---|
| Phase 3 | US2 정책 정보부터 원문·신청까지 | P1 | R2-1·3·5·6 | W1 (R2-6) | R2-1·3·5 |
| Phase 4 | US1 내 소득으로 신청할 수 있는 정책 | P1 | R2-9·11·12·13·14 | W4 (R2-14), W3 (R2-11) | R2-9·12·13 |
| Phase 5 | US5 안전한 로그인과 역할별 노출 | P1 | R2-7·8 | — | R2-7·8 |
| Phase 6 | US3 마감 일정 달력 | P2 | R2-2·4 | — | R2-2·4 |
| Phase 7 | US4 다크 모드 | P2 | R2-10 | W2 (R2-10) | — |

---

## Phase 1: Setup (공통 준비)

**Purpose**: 백업 파일 보호와 검증 기록 틀

- [X] T001 [P] `/Users/pioneer12/project2602mis/.gitignore`에 `backup/` 한 줄을 더한다. DB 백업 파일이 커밋되지 않게 한다. ‹공통 · C16(데이터 보존), R-205›
- [X] T002 [P] `/Users/pioneer12/project2602mis/specs/002-youth-policy-r2/verification.md`를 만든다. 칸: (1) 배포 전 기준선, (2) W1~W4 작업별 결과(FR 번호·확인 일시·계정·결과·증거), (3) R2별 수용 기준 확인(R2-1~R2-14), (4) NR-01~NR-23 표(확인 방법·결과·비고), (5) 배포·접속 확인. 계정 이름은 적되 비밀번호는 적지 않는다. ‹공통 · SC-201›

---

## Phase 2: Foundational (모든 스토리의 선행 조건)

**Purpose**: 고치기 전의 기준선을 남긴다. 이후 회귀 판단의 비교 대상이다.

**⚠️ CRITICAL**: 이 단계가 끝나기 전에는 코드를 고치지 않는다.

- [X] T003 운영 DB 백업과 행 수 기록: quickstart §1의 명령으로 `/Users/pioneer12/project2602mis/backup/ypm-<일시>.sql`을 만들고, 테이블 7개(`app_user`, `user_profile`, `mydata_consent`, `mydata_value`, `match_result`, `calendar_event`, `self_income`)의 행 수를 verification.md (1)에 적는다. 비밀번호는 `MYSQL_PWD` 환경변수로만 넘긴다. ‹공통 · C16, R-205›
- [X] T004 [P] 정적 검사 기준선: `backend`와 `frontend`에서 각각 `npm run lint`, `npm run typecheck`를 실행해 결과(통과/경고 수)를 verification.md (1)에 적는다. ‹공통 · NR-23›
- [X] T005 [P] 서비스 기준선: `./check_project.sh status` 결과와 `curl` 4건(`/`, `/api/health`, `/api/announcements/1/original`, `/api/dashboard/ops` → 200·200·200·401)을 verification.md (1)에 적는다. ‹공통 · NR-02, FR-206a›
- [X] T006 [P] 기준 중위소득 일치 확인: quickstart §6의 `diff` 명령으로 `backend/src/common/medianIncome.ts`와 `frontend/src/data/medianIncome.ts`의 1~6인 금액이 같은지 확인하고 기록한다. ‹FR-211b·FR-212b · R2-11·R2-12, plan C6›

**Checkpoint**: 기준선이 기록되면 스토리 작업을 시작한다.

---

## Phase 3: User Story 2 — 정책 정보부터 원문·신청까지 막힘없이 이동 (P1) 🎯 MVP

**Goal**: 대시보드 → 해설 → 원문 → 신청 사이트까지 어디를 눌러도 오류 화면이 없다. 재요청된 R2-6을 끝낸다(W1).

**Independent Test**: 실제 서비스에서 해설이 있는 모든 정책의 원문 링크(해설 화면 3곳)와 신청 링크를 열어 오류 0건. 원문이 없는 정책과 해설이 없는 정책(37번)을 포함한다.

### 남은 작업 (W1 · R2-6)

- [ ] T007 [US2] R2-6 오류 재현: 보고자에게 정책명·화면·기기·브라우저·시각을 받는다. 실제 서비스를 새로고침한 뒤 같은 조건으로 '원문 공고 파일'·'원문 공고 열기'·'원문 파일'을 누른다. 재현 여부와 원인(research R-201의 후보 1~4 중 무엇인지, 또는 새 원인)을 `/Users/pioneer12/project2602mis/design/2차 요구사항.md`의 R2-6 '비고 (원인 미확인)' 아래에 기록한다. 보고자 정보를 얻지 못하면 휴대폰 브라우저 1종을 포함해 정책 5개 이상으로 시도한 결과를 적는다. ‹FR-206e · R2-6›
- [ ] T008 [P] [US2] 해설 응답에 원문 유무 추가: `/Users/pioneer12/project2602mis/backend/src/modules/m06-explain/service.ts`의 `compose()` 반환값 `original`(현재 111행 `{ uri, applyUrl, text }`)에 `available: !!p.raw_text`를 더한다. 원문 텍스트는 이미 `p.raw_text`로 읽고 있으므로 쿼리는 바꾸지 않는다. contracts `Explanation.original.available`과 맞춘다. ‹FR-206d · R2-6›
- [ ] T009 [US2] 원문 링크 3개 방어: `/Users/pioneer12/project2602mis/frontend/src/views/ExplainView.vue`에서 `hasOriginal = computed(() => !!e.value?.original?.uri && e.value?.original?.available !== false)`를 만들고, '원문 공고 파일'(약 143행), '원문 공고 열기'(약 168행), '원문 파일'(약 233행)을 모두 `v-if="hasOriginal"`로 감싼다. `hasOriginal`이 거짓이면 그 자리에 `<span class="cap">원문 없음 · 주관 기관 안내를 확인해 주세요</span>`를 보여 준다. 링크의 `target="_blank" rel="noopener"`는 그대로 둔다. T008 다음에 한다. ‹FR-206b·FR-206d · R2-6›
- [ ] T010 [US2] 해설 404 안내: 같은 파일 `onMounted`의 `catch`(약 28행)에서 오류 코드가 `NOT_FOUND`(또는 HTTP 404)이면 `err` 대신 `notReady = true`로 두고, 화면에 '이 정책은 아직 해설을 준비 중이에요. 공고가 정리되면 볼 수 있어요.' 안내와 [혜택 결과로 돌아가기] 링크(`/screening`)를 보여 준다. 다른 오류는 지금처럼 `err`를 보여 준다. `frontend/src/api/client.ts`가 던지는 오류 객체에서 코드·상태를 읽는 방법을 먼저 확인한다. T009와 같은 파일이라 T009 다음에 한다. ‹FR-206c · R2-6, spec Edge Case›
- [ ] T011 [P] [US2] 원문 링크 전수 확인 스크립트: `/Users/pioneer12/project2602mis/backend/scripts/check-original-links.ts`를 새로 만든다. `../src/config/db.js`의 `q`로 `SELECT p.policy_id, p.title, rs.doc_id FROM policy p JOIN eligibility_ruleset rs ON rs.policy_id=p.policy_id AND rs.is_current=TRUE`를 읽고(읽기 전용), 첫 인자로 받은 도메인(기본 `https://p12.sumzip.com`)의 `/api/announcements/{doc_id}/original`을 차례로 연다. 200이 아닌 것과 합계(성공/실패)를 출력하고, 실패가 있으면 종료 코드 1로 끝낸다. 현재 판본이 없는 정책 수도 따로 출력한다. 실행: `cd backend && npx tsx scripts/check-original-links.ts https://p12.sumzip.com`. 비밀값을 출력하지 않는다. ‹FR-206c · R2-6, SC-205›
- [ ] T012 [P] [US2] 원문 주소 일치 확인: `backend/src/modules/m05-screening`(근거 드로어 응답)과 `backend/src/modules/m08-review`(검수 화면)에서 원문 링크가 `originalUri()`(`m01-collect/original.ts`)를 쓰는지 `grep -rn "originalUri\|raw_uri" backend/src/modules`로 확인한다. `raw_uri`를 그대로 내려주는 곳이 있으면 `originalUri(doc_id)`로 바꾼다. 결과를 verification.md에 적는다. ‹FR-206b · R2-6›

### 확인 (✔구현됨)

- [ ] T013 [US2] ✔구현됨 R2-1·R2-3·R2-5 수용 기준 확인: (1) 청년 계정으로 홈 '마감 임박 정책'의 정책 3개를 눌러 해설 화면 정책명이 같은지, 로그아웃 상태에서 누르면 로그인 후 그 해설로 가는지, 운영자 계정에서는 이동·`›` 표시가 없는지(FR-201a~d). (2) 해설 화면에 요약 카드·3단계 탭·조건 카드·서류 진행률·원문 표·스켈레톤이 있고, 요약 미제공 정책에서 '요약 미제공'과 원문 링크가 나오는지(FR-203a~g). (3) 청년도약계좌·국민취업지원제도·청년 전세임대주택·마음건강 바우처의 '신청하러 가기'가 각 신청 사이트를 열고, 창구 없는 정책 1개가 주관 기관 홈페이지를 여는지(FR-205a~c). 결과를 verification.md (3)에 적는다. ‹FR-201·FR-203·FR-205 · R2-1·R2-3·R2-5, NR-13›

**Checkpoint**: T011 스크립트 실패 0건, T009·T010 화면 확인, T007 기록이 있으면 US2 완료. (배포 후 실제 서비스 확인은 T040·T041에서 다시 한다.)

---

## Phase 4: User Story 1 — 내 소득으로 신청할 수 있는 정책 찾기 (P1)

**Goal**: 소득 제약 경고창이 실제 브라우저에서 동작함을 확인하고(W4), 소득분위 안내 창을 결과 카드·근거 드로어·해설 화면 어디서나 내 구간 강조와 함께 열 수 있게 한다(W3).

**Independent Test**: `youth36`(소득 제약 5건)으로 quickstart §4.3·§4.4를 수행해 안내 창 네 곳과 경고창 7가지 조작이 기대대로 동작. 시험 후 계정 상태를 되돌린다.

### 남은 작업 (W4 · R2-14)

- [ ] T014 [US1] 경고창 브라우저 확인: quickstart §4.4 표의 7가지 조작(요약 카드 '신청하러 가기' → 계속/확인/Esc/바깥 클릭, 서류·원문 단계 신청 버튼, 근거 드로어 '신청 페이지', 제약 없는 정책)을 `youth36`으로 실제 브라우저에서 수행하고 표 그대로 결과를 verification.md (2)에 적는다. 하나라도 기대와 다르면 `/Users/pioneer12/project2602mis/frontend/src/components/ApplyLink.vue`를 고친 뒤 다시 확인한다(Esc·바깥 클릭 처리, '계속' 시 `window.open(href, '_blank', 'noopener')`). ‹FR-214f·FR-214g · R2-14, SC-209›

### 남은 작업 (W3 · R2-11)

- [ ] T015 [P] [US1] 결과 카드에 소득 조건 문자열 추가: `/Users/pioneer12/project2602mis/backend/src/modules/m05-screening/service.ts`의 결과 카드 `map`(약 85~100행)에 `incomeRequired`를 더한다. 값은 판정 스냅샷 조건 중 `type === '소득'`인 항목의 `label`(예: '소득 8분위 이하')이고, 없으면 `null`이다. 정확한 사용자 분위는 넣지 않는다(FR-017). contracts `MatchCard`에 `incomeRequired`를 추가한다. ‹FR-211a·FR-211f · R2-11, NR-06›
- [ ] T016 [US1] 결과 화면에 안내 창 하나 두기: `/Users/pioneer12/project2602mis/frontend/src/views/ScreeningView.vue`에 `IncomeGuide`(`@/components/IncomeGuide.vue`)를 하나 두고 `guideOpen`, `guideMax` 상태를 만든다. 화면이 열릴 때 `get('/mydata')`를 한 번 불러(실패하면 무시) `myBand = parseBand(selfIncome?.band ?? values.find(v => v.item==='소득분위')?.masked)`를 계산한다(`MydataConsentView.vue` 28~29행과 같은 식, `parseBand`는 `@/data/medianIncome`). 두 `PolicyCard` 목록(적합 목록 약 109행, 소득 제약 영역 약 129행)에 `@income-guide="openGuide(m)"`를 연결하고, `openGuide`는 `guideMax = parseBand(m.incomeRequired ?? m.incomeLimit?.required)?.[1] ?? null`로 연다. T015·T017 다음에 한다. ‹FR-211a·FR-211e·FR-211f · R2-11›
- [ ] T017 [P] [US1] 결과 카드 안내 버튼: `/Users/pioneer12/project2602mis/frontend/src/components/PolicyCard.vue`의 `defineEmits`에 `incomeGuide: []`를 더하고, '내 소득분위 신청 가능'(30행)이나 '소득 조건 제약'(31행) 칩이 보일 때만 그 옆에 `<button class="chip" aria-label="소득분위 안내" @click="$emit('incomeGuide')">ⓘ 소득분위 안내</button>`를 둔다. ‹FR-211a · R2-11›
- [ ] T018 [P] [US1] 근거 드로어 안내 버튼: `/Users/pioneer12/project2602mis/frontend/src/components/EvidenceDrawer.vue`의 조건 목록에서 `rule_type === '소득'`인 줄(`label()`이 'N분위 이하'를 만드는 곳, 약 32행) 옆에 'ⓘ 구간별 금액' 버튼을 두고, 드로어 안에 `IncomeGuide`를 하나 둔다. `maxDecile`은 그 규칙의 `threshold_num`, `myBand`는 `data.incomeLimit?.myBand`를 `parseBand`로 바꾼 값(없으면 `null`). 드로어 위에 안내 창이 겹쳐도 포커스·Esc가 안내 창에 먼저 가는지 확인한다. ‹FR-211a·FR-211e · R2-11›
- [ ] T019 [P] [US1] 해설 화면 안내 창에 내 구간 넘기기: `/Users/pioneer12/project2602mis/frontend/src/views/ExplainView.vue` 245행의 `<IncomeGuide :open="guideOpen" :max-decile="incomeMax" …>`에 `:my-band`를 더한다. 값은 `e.incomeLimit?.myBand`가 있으면 그것을 `parseBand`로 바꾸고, 없으면 화면이 열릴 때 `get('/mydata')`(실패하면 무시)로 T016과 같은 식으로 구한다. 지금은 내 구간이 넘어가지 않아 해설 화면 안내 창에서 내 구간 강조(FR-211e)가 되지 않는다. T009·T010과 같은 파일이라 그 다음에 한다(이 경우 [P] 무시). ‹FR-211e · R2-11›

### 확인 (✔구현됨)

- [ ] T020 [US1] ✔구현됨 R2-9·R2-12·R2-13 수용 기준 확인: 청년 테스트 계정(1인 가구)으로 (1) 연동 화면의 '시연용 모의 데이터' 표시(FR-209a), (2) 연소득 1,200만·6,000만·2억 원 저장 시 1–2·7–8·9–10분위, 음수·100억 원 초과 거부(FR-212a·b), (3) 2억 원 저장 직후 결과 적합 수 변화와 삭제 후 원복(FR-212c·f), (4) '마이데이터에 연동' → '직접 입력' 표시·'연동됨' → 연소득 변경 시 '바뀐 값 다시 연동'(FR-213b·d), (5) 화면 어디에도 정확한 분위·금액 없음(FR-209c·FR-212e·FR-213g), (6) 감사 기록에 입력·삭제·연동이 금액 없이 남음(FR-212g·FR-213e)을 확인한다. 끝나면 연소득을 삭제하고 동의를 원래대로 되돌린 뒤, 되돌린 내용을 verification.md (3)에 적는다. ‹FR-209·FR-212·FR-213 · R2-9·R2-12·R2-13, NR-04·NR-06·NR-07›
- [ ] T021 [US1] ✔구현됨 R2-14 순서·영역 확인: `youth36`으로 `GET /api/matches` 응답과 결과 화면을 비교해 ①→②→③ 순서, '내 소득분위 신청 가능' 수 = `summary.incomeFit`, 소득 제약 영역 카드 수 = `summary.incomeLimited`, 나이·거주지 미충족 정책이 어느 영역에도 없음, 제약 정책 해설 상단 안내 문구를 확인한다. 마이데이터·직접 입력이 모두 없는 계정에서는 소득 조건 정책이 ③(조건 미확인)에 있는지도 본다. ‹FR-214a~e·FR-214h · R2-14, NR-05·NR-08·NR-09›

**Checkpoint**: 경고창 7가지·안내 창 네 곳 확인과 시험 계정 원복 기록이 있으면 US1 완료.

---

## Phase 5: User Story 5 — 안전한 로그인과 역할에 맞는 정보 노출 (P1)

**Goal**: 데모 계정·관리자 비밀번호가 어디에도 없고, 검증 배지가 역할에 맞게 보임을 확인한다. (코드 변경 없음)

**Independent Test**: 배포 화면 파일 비밀번호 검색 0건, 예전 관리자 비밀번호 로그인 실패, 같은 미검증 정책을 청년·관리자·운영 화면에서 비교.

- [ ] T022 [P] [US5] ✔구현됨 로그인·계정 확인: (1) 로그인 창에 '테스트 계정으로 바로 들어가기'가 없다(FR-208a). (2) 예전 비밀번호를 문서에 쓰지 않도록 예전 커밋에서 셸 변수로만 꺼낸다(quickstart §5의 `OLD_PWS=…` 명령). `grep -lE "$OLD_PWS" frontend/dist/assets/*.js || echo 0건`과 `git grep -lE "$OLD_PWS" || echo 0건`이 모두 0건이다(현재 판본 기준, FR-208b·d). (3) `$OLD_PWS`의 관리자 값으로 `POST /api/auth/login`이 실패한다(FR-208d). (4) README의 전문가·제휴사·청년 테스트 계정으로 직접 입력 로그인이 되고 역할별 첫 화면으로 간다(FR-208c, NR-01). 결과를 적되 비밀번호는 적지 않는다. ‹FR-208a~d · R2-8, SC-202, NR-01›
- [ ] T023 [P] [US5] ✔구현됨 검증 배지 확인: 미검증 룰셋 기반 정책 1개와 검증된 정책 1개를 골라 (1) 청년 계정: '검증 필요'·'미검증 룰셋 기반 · 검수 대기' 없음, 검증된 정책에 '검증됨' 있음, 미검증 정책에 배지 없음(FR-207a·b·c), (2) 관리자 계정: 두 배지와 안내 문구 있음(FR-207d), (3) 운영·전문가 화면: '검증됨'·'검증 필요'·'보류' 모두 보임(FR-207e, NR-17)을 확인한다. 대상 파일은 `frontend/src/components/VerifyBadge.vue`(14행 `visible`), `PolicyCard.vue`(34행), `EvidenceDrawer.vue`(57행). ‹FR-207a~e · R2-7, SC-204, NR-10›

**Checkpoint**: 두 확인이 통과하면 US5 완료.

---

## Phase 6: User Story 3 — 마감 일정을 달력으로 한눈에 보기 (P2)

**Goal**: 달력 보기와 D-Day 단일 표시가 수용 기준대로 동작함을 확인한다. (코드 변경 없음)

**Independent Test**: 일정이 여러 날에 걸친 계정으로 달력·목록 전환, 달 이동, 날짜 선택, 마감일이 바뀐 정책의 D-Day 칩 확인.

- [ ] T024 [P] [US3] ✔구현됨 달력 확인: `frontend/src/views/CalendarView.vue`에서 기본 보기 달력, 목록 선택 기억(`ypm.calView`), 6주 격자·흐린 앞뒤 달·주말 색·오늘 강조, 4건 이상 '+N건 더', 달 이동·'오늘'·월 일정 수·범례, 날짜 상세 5항목과 일정 취소, 빈 날 '다음 일정으로 이동', 폭 360px 깨짐 없음을 확인한다. 일정이 4건 이상인 날이 없으면 시험 계정에 일정을 담고 시험 후 취소한다. ‹FR-202a~g · R2-2, NR-14›
- [ ] T025 [P] [US3] ✔구현됨 D-Day 칩 확인: 마감일이 바뀐 정책(`deadline_history`에 '신규' 외 변경이 있는 정책)을 홈·결과·해설·캘린더에서 열어 칩 1개, 값 동일, 테두리와 '마감일이 변경되었어요' 툴팁을 확인한다. 상시 모집 정책은 '상시'로 보이는지도 본다. ‹FR-204a·b · R2-4, SC-211, NR-15·NR-16›

**Checkpoint**: 두 확인이 통과하면 US3 완료.

---

## Phase 7: User Story 4 — 다크 모드에서도 읽기 쉬운 화면 (P2)

**Goal**: 다크 모드에서 바탕·카드·보조 영역·테두리·주 버튼 글자가 기준 대비를 넘는다(W2). 밝은 테마는 바뀌지 않는다.

**Independent Test**: `node scripts/check-contrast.mjs` 실패 0건 + 대표 화면 6개(홈, S3 결과, S4 해설, S5 캘린더, 로그인 창, 운영 S0)를 다크·밝은 모드로 눈 확인.

- [ ] T026 [P] [US4] 대비 계산 스크립트: `/Users/pioneer12/project2602mis/frontend/scripts/check-contrast.mjs`를 새로 만든다. `src/styles/tokens.css`에서 `:root[data-theme='dark']` 블록의 `--이름: #rrggbb` 값을 읽고(밝은 테마 기본값은 `:root` 블록에서 상속값으로 읽음), WCAG 상대 휘도 대비를 계산해 아래 쌍을 검사한다. 단계 1.2 이상: bg↔surface, surface↔surface-2. UI 3.0 이상: line-strong↔surface, line-strong↔surface-2, hold-border·warn-border·ok-border·info-border·gate-border·fallback-border↔surface. 글자 4.5 이상: fg·fg-2·fg-3↔bg·surface·surface-2, accent↔surface, fg-inverse↔accent·accent-hover, gate-fg↔gate-bg, ok-fg↔ok-bg, warn-fg↔warn-bg, hold-fg↔hold-bg, info-fg↔info-bg, fallback-fg↔fallback-bg. 쌍별 값과 통과 여부를 표로 출력하고 실패가 있으면 종료 코드 1. 외부 패키지 없이 Node만 쓴다. 지금 값으로 돌리면 실패가 나와야 정상이다(research R-202 표). ‹FR-210a·b·c · R2-10, SC-210›
- [ ] T027 [US4] 다크 토큰 교체: `/Users/pioneer12/project2602mis/frontend/src/styles/tokens.css`의 `:root[data-theme='dark']` 블록(90행~)만 고친다. research R-202 시작값: `--bg #080706`, `--surface #1f1e19`, `--surface-2 #302e27`, `--line #5c594f`, `--line-strong #7f7b6f`, `--fg-3 #a9a598`, `--hold-border #7d7a99`, `--warn-border #d9730d`, **`--fg-inverse #13120e` 새로 추가**. `--fallback-bg`가 `--surface-2`와 같은 값이면 함께 `#302e27`로 맞춘다. T026 스크립트를 돌려 실패가 남으면 그 토큰만 조정해 0건이 될 때까지 반복하고, 최종 값을 verification.md에 적는다. 밝은 테마(`:root`) 값은 건드리지 않는다. ‹FR-210a·b·c·d · R2-10, C19›
- [ ] T028 [US4] 다크 모드 테두리 규칙: `/Users/pioneer12/project2602mis/frontend/src/styles/base.css` 끝에 `:root[data-theme='dark']` 범위로 `.card`, `input`, `select`, `textarea`, `table`(및 `th`, `td`)의 테두리 색을 `var(--line-strong)`으로 하는 규칙을 더한다. 기존 규칙이 쓰는 선택자 이름을 먼저 확인해 같은 선택자로 덮는다. `--line`은 장식용 구분선에 그대로 둔다. ‹FR-210b · R2-10›
- [ ] T029 [P] [US4] 직접 쓴 색 정리 — 해설·마이데이터·홈: `frontend/src/views/ExplainView.vue`(390·542·582행), `MydataConsentView.vue`(368·443행), `HomeView.vue`(634행)의 `#fff`·`white`를 확인한다. 강조색 바탕 위 글자면 `var(--fg-inverse)`, 카드·면 바탕이면 `var(--surface)`로 바꾼다. 행 번호는 바뀌었을 수 있으니 `grep -nE "#fff\b|\bwhite\b"`로 다시 찾는다. ExplainView는 T009·T010·T019 다음에 한다. ‹FR-210c·d · R2-10, NR-23›
- [ ] T030 [P] [US4] 직접 쓴 색 정리 — 공통 컴포넌트: `frontend/src/components/IncomeGuide.vue`(148행 덮개 `rgba(25,24,19,0.42)`, 196·200행 `white`, 208행), `EvidenceDrawer.vue`(94행 덮개, 172행 `white`), `ProgressRail.vue`(51·69·85행), `GateBlock.vue`(92행), `AppHeader.vue`(78행)를 같은 규칙으로 바꾼다. 덮개(scrim)는 다크 모드에서도 바탕과 구분되게 `:root[data-theme='dark']`에서 `rgba(0,0,0,0.6)` 정도로 따로 준다. GateBlock은 차단 블록이 다크 모드에서도 모양·문구로 우회 안내와 구분되는지 함께 본다. IncomeGuide·EvidenceDrawer는 T018 다음에 한다. ‹FR-210c·d · R2-10, NR-21›
- [ ] T031 [P] [US4] 직접 쓴 색 정리 — 관리·검수 화면: `frontend/src/views/admin/RoleAdminView.vue`(122행), `admin/UserAdminView.vue`(146행), `expert/ReviewWorkbenchView.vue`(359행)를 같은 규칙으로 바꾼다. ‹FR-210c · R2-10›
- [ ] T032 [US4] 다크·밝은 모드 화면 확인: 프론트를 빌드해(`cd frontend && npm run build` 후 로컬 `vite preview` 또는 개발 서버) 헤더 테마 버튼으로 다크 모드를 켜고 홈, S3 결과, S4 해설, S5 캘린더, 로그인 창, 운영 S0을 본다. 확인 항목: 카드와 바탕 구분, 입력란·표 테두리, 주 버튼 글자('신청하러 가기'), D-Day·배지·캘린더 범례 구분, 차단 블록과 우회 안내 구분. 같은 6개 화면을 밝은 모드로도 봐서 바뀐 곳이 없는지 확인한다. 결과를 verification.md (2)에 적는다. T027~T031 다음에 한다. ‹FR-210a~d · R2-10, SC-210, NR-21·NR-23›
- [ ] T033 [P] [US4] 스타일가이드 반영: `/Users/pioneer12/project2602mis/design/SD_05_스타일가이드_청년정책매칭플랫폼.html`의 다크 테마 색표를 T027 최종 값으로 고친다(`--fg-inverse` 다크 값 추가 포함). 바뀐 토큰과 이유(R2-10)를 색표 근처에 한 줄로 적는다. T027 다음에 한다. ‹FR-210e · R2-10›

**Checkpoint**: 스크립트 실패 0건, 6개 화면 다크·밝은 모드 확인, 스타일가이드 일치면 US4 완료.

---

## Phase 8: Polish & 문서 갱신

**Purpose**: 2차 결정에 맞춰 1차 명세·설계서를 고치고, 배포 전 정적 검사를 통과시킨다.

- [ ] T034 [P] 1차 명세 갱신: `/Users/pioneer12/project2602mis/specs/001-youth-policy-matching/spec.md`를 2차 spec의 '1차 명세 변경 사항' 표대로 고친다 — FR-021(일반 사용자 화면은 '검증됨'만, '검증 필요'는 관리자·운영·검수 화면), SC-004(측정 대상 한정), US1 시나리오 5, FR-019·FR-020(소득 단계 정렬, 소득 제약 영역), 프로필·마이데이터 FR(연소득 직접 입력과 판정 우선순위). 고친 항목마다 `(2차 명세 002 FR-2xx로 변경, 2026-12-05)`를 붙이고, Clarifications에 'Session 2026-12-05' 결정 4건을 더한다. ‹FR-207·FR-212·FR-213·FR-214 · R2-7·R2-12·R2-13·R2-14›
- [ ] T035 [P] UI/UX 설계서 갱신: `/Users/pioneer12/project2602mis/design/SD_02_UIUX설계서_청년정책매칭플랫폼.md`를 `design/2차 요구사항.md` §3 표의 SD_02 항목대로 고친다 — §3-3 C3 역할별 노출, §8 S4 카드형·3단계 탭, §9 S5 월 달력·D-Day 단일 표시, §2 홈→S4 경로, 로그인 창 데모 영역 삭제, 소득분위 안내 창(결과 카드·근거 드로어·해설·마이데이터 네 곳), 연소득 직접 입력 카드·'마이데이터에 연동'·'직접 입력' 표시, §7 S3 소득 제약 영역·경고창, 해설 '원문 없음'·'해설 준비 중' 안내(T009·T010). 와이어프레임은 기존 표기 방식을 따른다. ‹FR-201~FR-214 · R2-1~R2-4·R2-6·R2-7·R2-8·R2-11~R2-14›
- [ ] T036 [P] 계약 정리: `/Users/pioneer12/project2602mis/specs/002-youth-policy-r2/contracts/openapi-r2.yaml`에서 T008(`original.available`)·T015(`incomeRequired`)의 `x-status`를 `구현됨`으로 바꾸고 js-yaml로 읽히는지 확인한다(`cd backend && node -e "require('js-yaml').load(require('fs').readFileSync('../specs/002-youth-policy-r2/contracts/openapi-r2.yaml','utf8'))"`). ‹FR-206d·FR-211a · R2-6·R2-11›
- [ ] T037 정적 검사: `backend`와 `frontend`에서 `npm run lint`, `npm run typecheck`를 실행해 T004 기준선보다 나빠지지 않게 고친다(오류 0건). `npm run format:check`가 있으면 함께 돌린다. ‹공통 · NR-23›
- [ ] T038 2차 요구사항 문서 갱신: `/Users/pioneer12/project2602mis/design/2차 요구사항.md`의 진행 현황 표에서 R2-6·R2-10을 '반영 완료'로(결과에 따라), R2-11 비고의 '결과 카드·근거 드로어 안내 버튼 없음'을 반영 결과로, R2-14 비고의 '경고창 직접 확인 못 함'을 T014 결과로 바꾸고, §4 남은 작업 표를 정리한다. 반영 커밋 칸은 커밋 후 채운다. ‹FR-206·FR-210·FR-211·FR-214 · R2-6·R2-10·R2-11·R2-14›

---

## Phase 9: 배포와 최종 확인

**Purpose**: p12.sumzip.com에 배포하고 1차 기능이 깨지지 않았음을 확인한다. **마지막 작업(T041)이 2차 배포의 합격 판정이다.**

- [ ] T039 배포 전 백업: quickstart §1로 백업을 새로 만들고 행 수를 기록한다(스키마 변경이 없어도 한다). 이번 2차 남은 작업에는 스키마 변경이 없으므로 `db/apply.ts`는 실행하지 않는다. ‹공통 · C16, R-205›
- [ ] T040 배포와 2차 확인: `cd /Users/pioneer12/project2602mis && ./check_project.sh restart` 후 `./check_project.sh status`가 모두 정상인지 본다. 이어서 (1) `cd backend && npx tsx scripts/check-original-links.ts https://p12.sumzip.com` 실패 0건(SC-205), (2) 실제 서비스에서 해설 화면 원문 링크 3곳·'해설 준비 중'(`/explain/37`)·'원문 없음' 표시, (3) 다크 모드 대표 화면 6개, (4) 결과 카드·근거 드로어·해설의 소득분위 안내 창을 확인한다. 실패하면 이전 커밋으로 코드만 되돌리고 `./check_project.sh restart`한다(DB는 건드리지 않는다). 배포 후 테이블 7개 행 수가 T039와 같은지 확인한다. ‹FR-206·FR-210·FR-211 · R2-6·R2-10·R2-11, SC-205·SC-210, C16·C18·C19›
- [ ] T041 **1차 기능 회귀 점검과 p12.sumzip.com 접속 확인 (최종)**:
  1. **접속 확인**: PC 브라우저와 휴대폰 브라우저에서 `https://p12.sumzip.com`을 새로고침해 연다. 다음을 확인하고 응답 코드·화면을 기록한다: 홈 화면 표시, `https://p12.sumzip.com/api/health` 200, HTTPS 인증서 정상(브라우저 경고 없음), 배포된 화면 파일 이름이 `frontend/dist/assets/index-*.js`와 같음(`curl -s https://p12.sumzip.com/ | grep -o 'assets/index-[^"]*\.js'`), `/api/dashboard/ops` 비로그인 401, `/api/announcements/1/original` 200, 없는 번호 404 안내 페이지.
  2. **1차 기능 회귀 점검**: spec의 비회귀 조건 NR-01~NR-23을 표 순서대로 실제 서비스에서 확인한다. 각 조건의 '확인 방법' 열을 그대로 수행하고, 1차 `specs/001-youth-policy-matching/verification.md`의 스토리별 절차를 재사용한다. 반드시 포함: 네 역할 로그인과 첫 화면(NR-01), 운영 화면 차단(NR-02), 프로필 G2 차단 블록(NR-03), 동의 기본 해제와 미동의 경로(NR-04·NR-05), 마스킹(NR-06), 철회 즉시 파기(NR-07), 미확인 조건·0건 안내(NR-08·NR-09), 보류 제외(NR-10), 판정 스냅샷 보존(NR-11), 근거 드로어(NR-12), 해설 재사용·요약 미제공(NR-13), 일정 등록·외부 실패 대체(NR-14), 마감 변동 알림(NR-15), D-Day 일치·상시(NR-16), 검수·G1·G4(NR-17), 운영 화면 수동 수단 없음(NR-18), 수집 실행 기록(NR-19), 제휴 비식별(NR-20), 게이트 블록(NR-21), 감사 기록(NR-22), 해요체·모바일(NR-23).
  3. **기록과 판정**: 결과를 verification.md (4)·(5)에 NR 번호별로 적는다. **하나라도 실패하면 2차를 합격시키지 않는다**(SC-201). 실패 항목은 원인과 조치(되돌림 또는 수정 후 재확인)를 적는다. 시험으로 바꾼 계정 상태(연소득·동의·일정)는 모두 되돌리고 그 내용을 적는다.
  
  ‹NR-01~NR-23 · R2-1~R2-14 전체, SC-201·SC-202·SC-205, C17›

---

## Dependencies & Execution Order

### 단계 의존

```text
Phase 1 Setup ─▶ Phase 2 Foundational(기준선) ─┬─▶ Phase 3 US2 (W1) ─┐
                                               ├─▶ Phase 4 US1 (W4·W3) ┤
                                               ├─▶ Phase 5 US5 (확인) ──┤
                                               ├─▶ Phase 6 US3 (확인) ──┼─▶ Phase 8 문서·정적 검사 ─▶ Phase 9 배포 ─▶ T041 최종
                                               └─▶ Phase 7 US4 (W2) ───┘
```

- 스토리 단계끼리는 서로 기다리지 않는다. 다만 **같은 파일**을 고치는 작업은 순서를 지킨다(아래).
- Phase 7(다크 모드)은 다른 화면 수정이 끝난 뒤 한 번에 눈으로 확인하는 것이 좋다(plan 순서). T032는 T009·T010·T017·T018·T019가 끝난 뒤에 한다.
- T041은 모든 작업 뒤 **마지막**이다.

### 같은 파일 순서

| 파일 | 순서 |
|---|---|
| `frontend/src/views/ExplainView.vue` | T009 → T010 → T019 → T029 |
| `frontend/src/components/EvidenceDrawer.vue` | T018 → T030 |
| `frontend/src/components/IncomeGuide.vue` | T030 (T016·T018·T019는 이 파일을 고치지 않고 쓰기만 한다) |
| `backend/src/modules/m06-explain/service.ts` | T008 → T009 |
| `backend/src/modules/m05-screening/service.ts` | T015 → T016 |
| `frontend/src/styles/tokens.css` | T026(읽기) → T027 → T033 |
| `design/2차 요구사항.md` | T007 → T038 |
| `specs/002-youth-policy-r2/contracts/openapi-r2.yaml` | T015 → T036 |

## Parallel Examples

```text
# Phase 2 기준선 (T003 백업 뒤 나머지 동시에)
T004 정적 검사 기준선 | T005 서비스 기준선 | T006 중위소득 일치

# US2와 US1 남은 작업을 나눠서
담당 A: T008 → T009 → T010 (해설 화면) 그리고 T011 스크립트
담당 B: T015 → T017 → T016 (결과 화면 안내 버튼), T018 (근거 드로어)

# 확인만 하는 스토리는 언제든 병렬
T022 로그인·계정 | T023 검증 배지 | T024 달력 | T025 D-Day

# 다크 모드
T026 스크립트 → T027 토큰 → (T028 | T029 | T030 | T031 동시에) → T032 화면 확인 | T033 스타일가이드
```

## Implementation Strategy

### MVP (배포를 막는 것부터)

1. Phase 1~2: 기준선과 백업.
2. **Phase 3 US2 (W1, R2-6)**: 재요청된 링크 오류. 이것만 끝나도 사용자 불만 1건이 해소된다.
3. **T014 (W4)**: 경고창 확인. 코드 변경이 없으면 바로 끝난다.
4. 여기서 한 번 배포(T039·T040)하고 T041의 접속 확인 부분을 해도 된다.

### 이어서

5. Phase 4 나머지(W3 안내 버튼), Phase 5·6 확인.
6. Phase 7 다크 모드(W2) — 전 화면에 영향을 주므로 다른 화면 수정이 끝난 뒤.
7. Phase 8 문서·정적 검사.
8. Phase 9: 배포 → **T041 회귀 점검·접속 확인으로 2차 합격 판정.**

## 요약

| 구분 | 작업 수 | 번호 |
|---|---:|---|
| Phase 1 Setup | 2 | T001~T002 |
| Phase 2 Foundational | 4 | T003~T006 |
| Phase 3 US2 (P1) | 7 | T007~T013 (남은 작업 6, 확인 1) |
| Phase 4 US1 (P1) | 8 | T014~T021 (남은 작업 6, 확인 2) |
| Phase 5 US5 (P1) | 2 | T022~T023 (확인) |
| Phase 6 US3 (P2) | 2 | T024~T025 (확인) |
| Phase 7 US4 (P2) | 8 | T026~T033 |
| Phase 8 Polish·문서 | 5 | T034~T038 |
| Phase 9 배포·최종 | 3 | T039~T041 |
| **합계** | **41** | 코드·문서를 고치는 작업 23, 확인·운영 작업 18 |
