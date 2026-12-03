# 검증 기록 — 청년정책매칭플랫폼 (T101)

- 일시: 2026-11-30
- 대상: https://p12.sumzip.com (외부 nginx → 프론트 :9512 → `/api` 프록시 → 백엔드 :9532 → MariaDB)
- 방법: 공개 도메인으로 API 호출(curl), 헤드리스 Chrome으로 역할별 화면 확인

## 서비스 연계

| 점검 | 결과 |
|---|---|
| `https://p12.sumzip.com/` | 200, 앱 HTML |
| `https://p12.sumzip.com/api/health` | 200, `db: up` (9512 → 9532 프록시) |
| `https://p12.sumzip.com/screening` (SPA 딥링크) | 200 |
| 실행한 셸이 종료돼도 서비스 유지 | 확인 (`check_project.sh`가 새 세션으로 분리 실행) |

## RBAC 매트릭스 (HTTP 상태)

| API | 청년 | 운영자 | 전문가 | 제휴사 | 비로그인 |
|---|---|---|---|---|---|
| `/collection/dashboard` | 403 | 200 | 403 | 403 | 401 |
| `/admin/users`, `/admin/roles` | 403 | 200 | 403 | 403 | 401 |
| `/reviews/queue` | 403 | 403 | 200 | 403 | 401 |
| `/matches` | 200 | 403 | 403 | 403 | 401 |
| `/reports` | 403 | 200(전체) | 403 | 200(자기 조직) | 401 |
| `/audit` | 403 | 200 | 403 | 403 | 401 |

- 자기 자신의 역할 변경 → 422 `SELF`
- 관리자 역할에서 `admin:roles`·`admin:users` 제거 → 422 `LOCKOUT`
- 가입은 항상 '청년' 역할. 다른 역할은 운영자가 사용자·역할 화면에서 부여

## 사용자 스토리 Independent Test

| 스토리 | 시나리오 | 결과 |
|---|---|---|
| US1 | 가구원 수 없이 프로필 저장 | 422 `GATE_G2` "가구원 수 미입력 (BR-USR-01)" |
| US1 | 4항목 저장 후 스크리닝 | 적합 5 · 조건 미확인 6, 검증됨/검증 필요 배지, D-Day 포함 |
| US2 | 시드 수집(M01→M02) | 36개 공고 → 검증 필요/검증됨 32 · 보류 4(스캔본·필수항목 누락 → G1), 수집 실패 1(G0) |
| US3 | 오매칭인데 사유 없음 | 400 `REASON_REQUIRED` |
| US3 | '적합' 판정 | 룰셋 `검증필요 → 검증됨`, G1 해제, 재스크리닝 이벤트 |
| US3 | 공유 규칙(나이 ≤34) 보정 영향 미리보기 | 16개 정책 영향 → G4 차단·승인 대기 |
| US4 | Google 캘린더로 일정 담기 | 서류준비+신청마감 2건, 단계 알림 예약. 같은 정책 재등록 409 |
| US4 | 등록 후 조기마감 발생(시드) | 등록자 일정 `prev_event_date` 갱신 + '마감변동' 통지 |
| US5 | 동의 항목 없이 연동 | 422 `GATE_G3`, 폴백 '프로필만으로 계속' 제공 |
| US5 | 소득분위·주거형태 동의 | 마스킹 값만 노출 (`1–2분위`, 범주값) |
| US5 | 철회 | `mydata_value` 삭제 + `match_result.sensitive_snapshot` 파기, 접근 이력 보존 |
| US6 | 해설 요청 | 같은 판본 재요청 시 재사용(`reused=true`), 스캔본은 '요약 미제공' + 원문 링크 |
| US7 | 충북 세그먼트(표본 2) | 수치 없이 "표본 부족 — 수치 비공개", G5 기록 |
| US7 | 지자체가 '중개' 요청 | 422 (BR-BIZ-02) |

## 미검증·후속

- T005 완료(2026-11-30): ESLint 9 + typescript-eslint(+eslint-plugin-vue) + Prettier 적용, 전체 코드 1회 정리. `lint`·`format:check`·타입 검사 모두 통과, CI `lint` 단계 추가. 첫 실행에서 찾은 문제 수정: 마이데이터 연동 실패 사유 누락(감사 로그에 기록하도록), 식(expression) 문장으로 쓴 삼항 연산자, 미사용 변수
- T100 Dockerfile·compose·CI 파일만 작성. 이미지 빌드와 파이프라인 실행은 하지 않음. HTTPS는 기존 외부 nginx가 처리
- T099 설계서 후속 수정은 하지 않음
- Claude API 추출·해설(M02·M06)은 `ANTHROPIC_API_KEY`를 설정할 때만 동작. 미설정 시 규칙 기반 추출기 사용(현재 상태)
- 운영 상수의 [제안값]은 `backend/src/common/constants.ts`에 있음. 출시 전 확정 필요

## 2026-12-02 후속 작업 검증 (T104·T107·T108·T109)

대상: 로컬 백엔드 `:9532`(재시작 후), 공개 도메인. 방법: curl, 헤드리스 Chrome.

| 작업 | 점검 | 결과 |
|---|---|---|
| T104 | 비로그인 `GET /dashboard/overview` 키 | `kpi, categories, regions, deadlines`만 있음. 게이트·검수 적체·수집 상태 없음 |
| T104 | `GET /dashboard/ops` | 비로그인 401 · 청년 403 · 운영자 200 · 전문가 200 |
| T104 | 공개 도메인 overview에 `"gates"` 포함 | 0건 |
| T107 | `youth03` 동의 철회 (`DELETE /consents/2`) | 200. `mydata_value` 3→0, `sensitive_snapshot` 31→0, 철회 이력 1건. 파기는 M05 `purgeSensitive`가 같은 트랜잭션에서 수행 |
| T108 | `youth04` 비활성화 → 로그인 → 재활성화 | 200 → 403 → 200. 원래 상태로 복구함 |
| T108 | 자기 역할 변경 / 소속 없는 제휴사 지정 | 422 `SELF` / 422 `PARTNER_REQUIRED` |
| T109 | 백엔드 없는 프록시로 띄운 빌드 (`/api` → 빈 포트) | 상단 배너 "일시적으로 연결이 원활하지 않아요" 표시, 페이지 본문은 계속 렌더링 |
| 정적 검사 | backend `typecheck`·`lint`·`format:check`, frontend `lint`·`format:check`·`build` | 모두 통과 |

**확인하지 못한 것**
- 정상 백엔드에 연결된 홈 화면(비로그인·운영자)은 헤드리스 Chrome이 렌더링 중에 충돌해(exit 138/139) 브라우저로 확인하지 못했다. 템플릿 타입 검사와 API 응답 확인으로 대신했다. 브라우저에서 직접 확인이 필요하다.
- 백엔드가 복구된 뒤 배너가 사라지는지는 확인하지 못했다(30초 재확인 로직은 코드 검토만).

**데이터 변경**: 시드 계정 `youth03`의 마이데이터 동의가 실제로 철회된 상태다. `npm run db:reset`으로 되돌릴 수 있다.

## 2026-12-02 (2차) T106·T110·T100·T099 및 전체 서비스 검증

조건: **기존 데이터 삭제·초기화 없음.** 스키마는 `db:apply`(멱등)만 실행했고, 실행 전후 주요 테이블 행 수가 같았다(사용자 57, 정책 43, 매칭 1,880, 동의 22, 일정 162, 검수 57, 게이트 40, 감사 323, 권한 부여 25). 새 테이블은 `app_setting` 하나(34개).

### 기능 작업

| 작업 | 점검 | 결과 |
|---|---|---|
| T106 | QA 신규 계정(`qa-expiry-1202`)으로 가입·프로필·스크리닝·동의 후, **그 계정의 동의만** 유효기간을 어제로 바꾸고 `expireDue()` 실행 | 만료 대상 1건(이 계정만). 민감값 2→0, 민감 스냅샷 35→0, 동의 '철회', 이력 `유효기간 만료` 1건, 재동의 안내 통지 1건. 다른 만료 대상 0건 |
| T106 | 기존 데이터에 만료 동의가 있는지 | 0건(가장 이른 만료일 2027-11-30). 잡이 기존 데이터를 지우지 않음 |
| T110 | `GET /admin/settings` | 비로그인 401 · 청년 403 · 전문가 403 · 관리자 200(9개 항목, 모두 기본값) |
| T110 | 값 검증 | 표본율 1.5 → 422, 알림 단계 중복 → 422, 없는 키 → 404, 청년 PUT → 403 |
| T110 | 변경 → 복원 | 200, `overridden` true → false. 감사 로그 `설정변경`·`설정기본값복원` 각 1건. 최종 `app_setting` 0행(기본값 상태) |
| T100 | `docker build` backend·frontend | 둘 다 성공 |
| T100 | 별도 포트(19532·19512) 컨테이너 실행 | backend health `db: up`, frontend `/api/health` 200(nginx 프록시), `/`·`/screening` 200, overview 공개 키만. 확인 후 컨테이너·네트워크 삭제. 통지 잡(10분 주기)이 겹치지 않게 30초 안에 종료 |
| T100 | GitLab 파이프라인 | **미실행**(원격 push 필요) |
| T099 | 설계서 후속 수정안 | `design-followup.md` 작성. 원본 미수정 |

### 전체 서비스 (프론트 프록시 `localhost:9512/api`와 공개 도메인 `p12.sumzip.com/api` 모두 25/25 통과)

| 영역 | 점검 | 결과 |
|---|---|---|
| 로그인 | admin·ops(운영자), expert(전문가), partner·bank(제휴사), demo·youth01(청년) | 모두 200, 역할 일치. 권한 수 운영자 9 · 전문가 6 · 제휴사 3 · 청년 7 |
| 로그인 | 틀린 비밀번호 / 없는 아이디 / 토큰 없음 / 위조 토큰 | 401 / 401 / 401 / 401 |
| RBAC 행렬 | openapi `x-perm`이 있는 GET 17개 × (비로그인·운영자·전문가·제휴사·청년) | 불일치 0. 비로그인은 전부 401, 권한 없는 역할은 전부 403 |
| 관리자 기능 보호 | 청년의 역할 권한 변경, 전문가의 사용자 변경, 제휴사의 설정 변경 | 모두 403(데이터 변경 없음) |
| 관리자·일반 분리 | 운영자는 `/profiles/me`·`/matches`·`/mydata`·`/events` 403, 청년은 `/admin/*`·`/audit`·`/gates`·`/collection/dashboard` 403 | 설계대로 분리 |
| 메인 대시보드 | 비로그인 `/dashboard/overview` | 200, 키 `categories, deadlines, kpi, regions`. kpi에 운영 지표 없음 |
| 메인 대시보드 | `/dashboard/ops` | 운영자 200(게이트 G0~G5 합계), 청년 403, 제휴사 403, 비로그인 401 |
| 역할별 첫 화면 API | 청년 `/matches`, 운영자 `/collection/dashboard`, 전문가 `/reviews/queue`, 제휴사 `/partnership-requests` | 모두 200 |
| 프론트 라우트 | 라우터 `meta.perm`과 메뉴 `perm`, 화면이 부르는 API의 `x-perm` | 일치(설정 화면 `admin:roles` 포함) |
| 프론트·백 연계 | SPA 경로 15개(로컬·도메인), 번들, 설정 화면 청크 | 모두 200 |
| 시드 데이터 | 역할 4 · 권한 16 · 부여 25, 룰셋 검증됨 24·검증필요 12·보류 6, 게이트 G0~G5 사례, 보정 규칙 2, 제휴 요청 6·캠페인 4, 수집 실행 184, 활동 987 | 정상. 정책 43(시드 37 + 스케줄러 수집 6) |
| 품질 | backend `format:check`·`lint`·`tsc`, frontend `format:check`·`lint`·`build` | 모두 통과 |
| 쓰기 소유 | `UPDATE match_result`·`UPDATE app_user`가 소유 모듈 밖에 있는지 | 0건 |

### check_project.sh

| 명령 | 결과 |
|---|---|
| `stop` | exit 0, 1초. backend·frontend 000, 도메인 502(정상적인 중지 상태) |
| `start` | exit 0, 2초. backend 200, frontend 200, 도메인 200 |
| `restart` | exit 0, 3초. backend PID 교체, 모두 200 |
| `start`(이미 실행 중) | exit 0. 기존 프로세스를 종료하고 다시 띄움, 중복 프로세스 없음(포트당 1개) |
| `status` | exit 0, 점검 9개 모두 ✓(프로세스 2, 로컬 3, 도메인 3, 기타) |
| `logs 5` | exit 0, 오류 없음 |

### 확인하지 못한 것 · 남은 것

- 브라우저 화면 확인: 헤드리스 Chrome이 실제 백엔드에 연결된 페이지에서 충돌(exit 138/139)해 실제 화면을 보지 못했다. 운영 설정 화면, 비로그인·운영자 홈을 사람이 한 번 열어 봐야 한다.
- GitLab 파이프라인(T100), T102·T103·T105·T111·T112(결정 필요).
- 포트 9513에 다른 계정(11/20 시작)의 `vite preview`가 떠 있다. 이 프로젝트 스크립트와 무관해 건드리지 않았다.

### 검증 중 남은 데이터

- 2026-12-03 `db:reset`으로 다시 시드했으므로 위 QA 계정(`qa-expiry-1202`)과 `youth03` 철회 상태는 더 이상 없다.

## 2026-12-03 T102·T103·T105 (결정 반영)

결정: T102 = (A) 코드를 명세에 맞춤, T105 = 이벤트로 전환, T112 = 이번에는 보류(그래서 T100 GitLab 파이프라인도 미실행).

### 변경

- `m02-extract/service.ts`: 필수 충족 + 신뢰도 ≥ 임계 → '검증됨'(queued_at 없음, G1 없음) / 필수 충족 + 신뢰도 미달 → '검증필요'(검수 큐) / 필수 누락·파싱 실패 → '보류' + G1.
- `m02-extract/llm.ts`: 규칙 기반 추출기가 단서 조항("별도 공고", "달라질 수 있", "추후 안내")을 보면 신뢰도 0.25 감점. 이전에는 필수 항목이 다 있으면 신뢰도가 항상 임계 이상이어서 '검증필요'가 생길 수 없었다.
- `connectors/catalog.ts`: 공고 11건에 `ambiguous`(단서 조항 문구) 추가 → 시드에 세 상태가 모두 생긴다.
- `common/events.ts`: `review.verified`·`review.reextract`·`correction.approved` 추가. M08 `service.ts`·`correction.ts`는 M02를 import하지 않고 이벤트를 보낸다. M02가 구독해서 `markVerified`·`composeRuleset`·`applyCorrection`(+ 재스크리닝 요청)을 수행하고, 실패하면 감사 로그 '환류실패'에 남긴다.
- S6 `ReviewWorkbenchView.vue`: 판정·승인 후 큐를 즉시 + 1.5초 뒤에 다시 불러온다. 재추출 결과 대신 '재추출 요청됨'을 표시한다.
- HOME G1 설명, 설정 라벨(`EXTRACT_CONFIDENCE_MIN`)을 새 규칙에 맞게 고침.
- 시드: 전문가 '적합' 비율 0.68 → 0.45(검증필요 시연 건 확보).

### 결과

| 항목 | 결과 |
|---|---|
| `grep -n "m02-extract" backend/src/modules/m08-review/*.ts` | 결과 없음 ✅ |
| backend `typecheck`·`lint`·`format:check`, frontend `lint`·`build` | 모두 통과 ✅ |
| 시드 룰셋 분포(현행) | 검증됨 28(자동 22, 전문가 판정 6) · 검증필요 4(신뢰도 0.72) · 보류 5(신뢰도 0~0.59) ✅ |
| 열린 G1 | 5건, 모두 '보류' 룰셋. 검증됨·검증필요에는 G1 없음 ✅ |
| US2: 검증필요 건 노출 | demo 청년 매칭 9건 = 검증됨 8 + '검증 필요' 1 (배지 표시, SC-004) ✅ |
| US3: 보류+G1 건 '적합' | 응답 `feedback: review.verified` → 이벤트 처리 후 룰셋 검증됨, 정책 '반영', 열린 G1 0 ✅ |
| US3: 오매칭 + 재추출 | 응답 `reextract: {queued:true}` → 같은 정책에 v2 생성, v1 is_current=FALSE ✅ |
| US3: 오매칭 사유 없음 | 400 ✅ |
| US3: G4 보정 승인 | 응답 즉시 → 영향 정책 3개 모두 새 판본 '검증됨' ✅ |
| 환류 실패 | 감사 로그 '환류실패' 0건 |
| RBAC·도메인 (`localhost:9512/api`, `p12.sumzip.com/api` 각 17개) | 모두 통과: 공개 overview 200, `/dashboard/ops` 비로그인 401·청년 403·운영자·전문가 200, `/reviews/queue` 전문가 200·청년 403·비로그인 401, `/admin/users` 운영자 200·전문가·청년 403, `/admin/settings` 운영자 200·제휴사 403, `/collection/dashboard` 운영자 200·청년 403 ✅ |
| `check_project.sh status` | 점검 9개 모두 ✓ ✅ |

US3 검증으로 바뀐 데이터는 다시 시드해 되돌렸다.

### 남은 것

- T100 GitLab 파이프라인: T112(평문 접속정보) 결정 뒤 push가 필요하다.
- T111 운영 상수 확정: 결정 주체(운영·전문가·기획·법무·개인정보보호)의 승인이 필요하다.
- T112: 팀 결정 대기.
- 브라우저로 S6 화면을 직접 열어 보는 확인은 하지 않았다(API·빌드로만 확인).
