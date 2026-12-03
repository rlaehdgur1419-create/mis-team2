# Research: 청년정책매칭플랫폼

**Plan**: [plan.md](./plan.md) · **Date**: 2026-12-02

Technical Context에 남은 NEEDS CLARIFICATION은 없다. 기술 스택은 `Intent-Plan.md`가 정했다. 아래는 구현에서 실제로 내린 결정과 그 근거를 기록한 것이다. 각 항목은 결정, 근거, 검토한 대안 순서로 적었다.

## R-01 Express 5 채택

- **결정**: Express 5.x (`^5.3.0`)
- **근거**: async 핸들러에서 거부된 Promise가 에러 미들웨어로 자동 전달된다. `@types/express` 5와 타입이 맞는다. 라우팅 문법 차이는 이 프로젝트의 단순 경로에 영향이 없다.
- **대안**: Express 4.x(Intent-Plan 명시). async 에러를 수동으로 전달해야 해서 기각했다. 공통 `wrap()`은 두 버전 모두에서 동작하도록 유지했으므로, 4.x로 되돌려도 수정 범위는 작다.

## R-02 DB 접근: mysql2 직접 SQL

- **결정**: ORM 없이 `config/db.ts`의 `q`·`one`·`exec` 헬퍼와 prepared statement(`?` 바인딩)를 쓴다.
- **근거**: Intent-Plan이 "SQL 쿼리 기반"을 지정했다. 설계 DDL·뷰를 그대로 옮기기 쉽고, 모듈별 테이블 소유(C1)를 코드 리뷰로 확인하기 쉽다.
- **대안**: Prisma, TypeORM. 생성 컬럼·뷰·CHECK 제약 표현이 제한되고, 스택 지정과도 맞지 않아 기각했다.

## R-03 PostgreSQL DDL → MariaDB 변환 (F-17)

- **결정**: `INTEGER PRIMARY KEY` → `INT AUTO_INCREMENT`, 부분 UNIQUE(`is_current`) → 생성 컬럼 `current_key` + UNIQUE, 날짜 차 → `DATEDIFF()`, 트리거 3종 → 서비스 로직.
- **근거**: MariaDB는 부분 인덱스를 지원하지 않는다. `IF(is_current, policy_id, NULL)`은 NULL이 중복을 허용하므로 "정책당 현행 1개"를 DB 수준에서 보장한다. 트리거를 서비스로 옮긴 이유는 게이트·감사 기록을 M00이 단독으로 쓰게 하기 위해서다(SD_04).
- **대안**: 앱 코드만으로 현행 유일성 보장. 경합 때 깨질 수 있어 기각했다.

## R-04 인증·인가

- **결정**: 아이디·비밀번호 로그인(bcrypt 해시), JWT(HS256, 12시간) Bearer 헤더, 프론트는 `localStorage`에 보관. 권한은 `rbac_role_permission`을 30초 메모리 캐시(권한 편집 시 즉시 무효화)로 조회하고 `requirePerm(...codes)`로 검사한다(OR 조건). 가입은 항상 '청년' 역할이고, 다른 역할은 운영자가 부여한다.
- **근거**: F-14(인증 설계 없음)를 해소한다. 역할 4개와 권한 16개를 코드 수정 없이 재배정할 수 있다. 자기 역할 변경(`SELF`)과 관리자 권한 제거(`LOCKOUT`)는 서버에서 막는다.
- **대안**: httpOnly 쿠키 세션. CSRF 대책이 함께 필요하고 단일 도메인 프록시 구성에서 이점이 작아 보류했다. XSS 위험이 커지면 다시 검토한다.
- **이메일**: AES-256-GCM 암호문(`email_enc`)과 조회용 HMAC-SHA256(`email_hash`, 소문자·공백 정규화, UNIQUE)을 함께 저장한다.

## R-05 민감정보 보호와 철회 (F-04, FR-017·018)

- **결정**: 마이데이터 값은 AES-256-GCM으로 저장하고, 화면에는 `value_band`(구간·범주)만 내보낸다. 판정 스냅샷은 비민감 `cond_snapshot`과 민감 `sensitive_snapshot`으로 나눴다. 철회하면 `mydata_value` 행을 삭제하고 `sensitive_snapshot`을 NULL로 만든다. `consent_access_log`에는 값 없이 행위만 남긴다.
- **근거**: Clarification 결정 2(철회 즉시 파기)를 따른다. 판정 결과와 룰셋 버전은 남겨서 FR-023의 추적성을 유지한다.
- **대안**: 소프트 삭제 플래그. 값이 남아 SC-002를 위반하므로 기각했다.

## R-06 자격요건 추출 엔진

- **결정**: `ANTHROPIC_API_KEY`가 있으면 Claude API(`claude-sonnet-5-5`)로 구조화 추출·해설을 하고, 없으면 정규식 기반 `heuristicExtract`를 쓴다. 두 엔진은 같은 `Extraction` 형식(rules, deadline, documents, confidence, missing, engine)을 반환한다.
- **근거**: 키 없이도 데모와 검증이 된다. 엔진을 바꿔도 M02 하위 로직(상태 결정, G1)은 그대로다.
- **대안**: LLM만 쓰는 방식. 키·비용 의존성 때문에 시연과 CI가 불가능해져 기각했다.
- **열린 문제**: 상태 결정 규칙이 FR-021과 다르다 → plan D-01·P-02.

## R-07 외부 연동 어댑터

- **결정**: `Connector`(공공데이터원 3종), `MydataProvider`, `CalendarAdapter`(Google·Apple) 인터페이스를 두고, 현재는 모의 구현을 쓴다. Google 모의는 25% 확률로 실패를 주입해 FR-028 폴백 경로를 실제로 타게 한다.
- **근거**: 마이데이터 사업자 연계에는 법적 자격이 먼저 필요하다(spec 의존성). 수집 API 키와 OAuth 앱 등록도 아직 없다.
- **대안**: 실제 API 우선 연동. 선행 조건이 충족되지 않아 보류했다.

## R-08 배치 작업

- **결정**: node-cron을 백엔드 프로세스 안에서 돌린다. 수집은 `COLLECT_CRON`(기본 6시간), 알림 발송은 10분 주기, 시간대는 Asia/Seoul이다. M08→M05 재스크리닝 같은 모듈 간 연계는 프로세스 내 EventEmitter(`common/events.ts`, `setImmediate`)로 비동기 처리한다.
- **근거**: 단일 인스턴스 운영(`check_project.sh`)에서 외부 큐 없이 SD_04의 "비동기 이벤트" 불변식을 지킨다.
- **대안**: BullMQ와 Redis. 인프라가 늘어나므로 보류했다. 다중 인스턴스로 갈 때 필요하다(이 경우 cron 중복 실행 방지도 필요).
- **제약**: 수동 수집 실행 API는 두지 않는다(FR-013).

## R-09 단일 마감 기준 (F-11, FR-031)

- **결정**: `policy.current_deadline`을 유일한 현재 마감으로 쓰고, 변동은 `deadline_history`에 누적한다. D-Day는 저장하지 않고 조회할 때 `common/dday.ts`(서버)와 `DATEDIFF`(뷰)로 계산한다.
- **근거**: 목록(S3)과 캘린더(S5)의 D-Day가 어긋나지 않게 한다.

## R-10 프론트엔드 구조

- **결정**: 라우트 `meta.perm`과 `auth.can()`으로 화면 접근을 막고, 권한이 없으면 `/forbidden`으로 보낸다. 게이트 UI는 `GateBlock`(사라지지 않는 차단 블록)과 `LockedAction`(잠금 사유 상시 표시) 공통 컴포넌트로 통일한다. 스타일 토큰은 SD_05를 `styles/tokens.css`로 옮겼다.
- **근거**: FR-042·043·044(차단을 토스트로 알리지 않음, 사유 상시 표시, 모양과 문구로 구분)를 화면마다 일관되게 지킨다.
- **대안**: UI 라이브러리(Vuetify 등). SD_05의 시각 규칙과 충돌해 기각했다.

## R-11 배포

- **결정**: 현재 운영은 호스트 직접 실행이다(`check_project.sh`: 프론트 빌드 → 백엔드 9532 → vite preview 9512, `/api` 프록시). 외부 nginx가 HTTPS를 처리한다. Dockerfile·compose·GitLab CI(lint → typecheck/build → main 브랜치 이미지 빌드)는 대안으로 작성만 했다.
- **근거**: 기존 서버의 nginx·도메인 구성을 재사용한다.
- **미검증**: 이미지 빌드와 파이프라인 실행(plan P-05).

## R-12 설계 미확정 상수의 처리

- **결정**: 설계서(SD_01 §11-3, SD_02 §14, SD_03 §18, SD_04 §9 #6)가 일부러 비워 둔 값을 `backend/src/common/constants.ts`와 `COLLECT_CRON`에 **[제안값]**으로 넣었다. 값은 아래와 같다.
  - 추출 신뢰도 임계 0.75, 검수 표본율 5%, 비식별 임계 5
  - 동의 유효기간 365일, 알림 단계 D-7·3·1·0, 서류 준비 D-7
  - 수집 재시도 2회, 수집 주기 6시간, 감사 보존 1095일
- **근거**: 값이 없으면 G1·G5·알림을 실행하거나 시연할 수 없다. 출처가 설계가 아님을 주석과 이 문서에 [제안값]으로 표시해, 설계의 "지어내지 않음" 원칙(SD_03 D5)과 충돌하지 않게 했다.
- **대안**: 값을 비워 두고 해당 기능을 끄는 방식. US2·US3·US4·US7의 검증이 불가능해져 기각했다.
- **후속**: spec의 결정 주체 표(운영·행정 전문가·법무·기획)대로 확정하고, 재배포 없이 바꿀 수 있게 설정 테이블이나 env로 옮긴다(plan P-04, D-08).

## R-13 설계 모델 간 충돌 시 우선순위

- **결정**: 명세(Clarifications) > SD_05 스타일가이드 > SD_02 UI/UX > 나머지 설계서 순으로 따른다. 충돌 18건과 그 처리는 [design-review.md](./design-review.md)를 따른다.
- **근거**: spec Assumptions의 '설계서 충돌 시 적용한 판단'. SD_05가 가장 최근 문서이고, Clarification 3건은 사용자가 결정했다.
- **적용 예**:
  - G3 동의 기본값은 해제로 하고 [전체 동의] 버튼은 없앴다(F-16).
  - S7 임계 미달 세그먼트의 수치는 숨겼다(F-16).
  - S0은 로그인 필수다(F-07).
  - 미검증 건은 매칭 결과에 '검증 필요'로 노출한다(F-01).
- **예외**: FR-021의 상태 전이는 구현이 명세가 아닌 SD_01 G1 조건을 따른다. plan D-01에 기록하고 결정을 기다린다.
