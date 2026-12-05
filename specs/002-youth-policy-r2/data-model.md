# Data Model: 청년정책매칭플랫폼 2차 개선

**Feature**: `002-youth-policy-r2` | **Date**: 2026-12-05 | **Plan**: [plan.md](./plan.md)

1차 데이터 모델([1차 data-model.md](../001-youth-policy-matching/data-model.md), 테이블 33개·뷰 7개)을 그대로 쓴다. 이 문서는 2차에서 **더하거나 넓힌 것**과 **저장하지 않고 계산하는 값**만 적는다. DB는 MariaDB `ABC9pioneer12`, 스키마 원본은 `backend/db/schema.mariadb.sql`이다.

## 1. 변경 요약

| 대상 | 변경 | R2 | 운영 DB 반영 | 기존 데이터 |
|---|---|---|---|---|
| `self_income` | **새 테이블** | R2-12 | 반영됨 (2026-12-05, `db/apply.ts`) | 영향 없음 |
| `mydata_value.value_source` | **열 추가** | R2-13 | 반영됨 (2026-12-05) | 기존 행 = '마이데이터' |
| `v_mydata_masked` | `value_source` 열 노출 | R2-13 | 반영됨 | 뷰 |
| `app_user` (admin·ops 행) | 비밀번호 해시만 교체 | R2-8 | 반영됨 (2026-12-05) | 다른 열·행 그대로 |
| `policy.apply_url` | 값 규칙 변경(열은 1차에 있음) | R2-5 | 반영됨 | 시드·수집 경로가 같은 규칙으로 다시 채움 |
| 남은 작업(R2-6·R2-10·R2-11) | **테이블 변경 없음** | — | — | — |

## 2. 엔티티

### 2.1 직접 입력 소득 — `self_income` (새 테이블)

| 열 | 형식 | 규칙 |
|---|---|---|
| `user_id` | INT PK, FK → `app_user` | 사용자당 1행 |
| `annual_income_enc` | VARCHAR(400) NOT NULL | 가구 연소득(원, 세전)을 AES-256-GCM으로 암호화한 값(1차 SD_03 D6와 같은 키) |
| `entered_at` | DATETIME NOT NULL | 마지막 입력·수정 시각 |

- **검증**: 정수, 0 이상, 100억 원 이하(`routes.ts`의 zod). 화면에서는 만 원 단위로 받는다(FR-212a, R-206).
- **소득분위는 저장하지 않는다.** 쓸 때마다 `common/medianIncome.ts`로 계산한다(SD_03 D2 유도값 비저장). 그래서 가구원 수 변경, 기준 중위소득 갱신이 자동 반영된다.
- **삭제**: `DELETE /mydata/self-income` → 행 삭제(파기) + 이 값으로 연동한 `mydata_value`(출처 '직접입력') 파기(FR-212f, FR-213f).
- **쓰기 소유**: M04(마이데이터). 1차 C1 규칙 유지.
- **감사**: 입력·삭제·연동 때 `audit_log`에 금액 없이 기록(FR-212g).

### 2.2 마이데이터 값 — `mydata_value` (열 추가)

| 열 | 변경 | 규칙 |
|---|---|---|
| `value_source` | 추가: VARCHAR(10) NOT NULL DEFAULT '마이데이터' | '마이데이터'(사업자 수신) 또는 '직접입력'(R2-13 연동) |

- **상태 전이 (소득분위 항목)**:

```text
(없음) ──사업자 수신──▶ 마이데이터
(없음) ──'마이데이터에 연동'──▶ 직접입력        (동의가 없으면 소득분위만 동의한 새 동의 생성)
마이데이터 ──'마이데이터에 연동'──▶ 직접입력
직접입력 ──'바뀐 값 다시 연동'──▶ 직접입력        (구간만 갱신)
직접입력 ──사업자 재수신──▶ 마이데이터            (판정에는 self_income이 계속 먼저 쓰임)
직접입력 ──직접 입력 삭제──▶ (파기)              (동의는 켜진 채 '값 없음')
마이데이터·직접입력 ──철회·만료──▶ (파기)         (1차 FR-018 그대로)
```

- 화면 표시는 `v_mydata_masked`의 `value_masked`(구간)와 `value_source`만 쓴다(FR-017).

### 2.3 기준 중위소득표 — 코드 상수 (테이블 아님)

| 위치 | 용도 |
|---|---|
| `backend/src/common/medianIncome.ts` | 소득분위 계산(판정·구간 표시) |
| `frontend/src/data/medianIncome.ts` | 안내 창 표, 입력 중 예상 구간 |

- 내용: 적용 연도(2026), 가구원 수 1~6인(7인 이상은 6인 값), 월 금액, 분위 ↔ 중위소득 비율(30·50·70·90·100·130·150·200·300%, 10분위는 300% 초과).
- **두 파일의 값이 같아야 한다.** 갱신 절차는 [quickstart.md](./quickstart.md) §6.

### 2.4 매칭 결과의 소득 단계 — 계산값 (열 추가 없음)

`match_result`에 열을 더하지 않는다. 결과 목록을 만들 때(`m05-screening/service.ts`) 판정 스냅샷의 조건별 결과에서 계산한다.

| 계산값 | 조건 | 단계 (FR-214a) |
|---|---|---|
| `incomeFit` | 판정 '적합' + 소득 조건 '충족' | ① |
| (기본) | 판정 '적합', 소득 조건 없음 | ② |
| (기본) | 판정 '조건미확인' | ③ |
| `incomeLimit = { required }` | 판정 '부적합'이고 **소득 조건만** '미충족' (`incomeLimit.ts`의 `incomeOnlyFailure`) | ④ 별도 영역 |
| — | 소득 외 조건 미충족 | 결과에서 제외 (FR-214d) |

- 해설·근거 응답의 `incomeLimit = { required, myBand }`도 같은 함수(`incomeLimitFor`)에서 만든다.
- 철회로 `sensitive_snapshot`이 파기되면 ①·④ 판단 근거가 사라져 ③으로 돌아간다(Edge Case).

### 2.5 해설 응답의 원문 정보 — 계산값 (R2-6 남은 작업)

| 필드 | 지금 | 2차 |
|---|---|---|
| `original.uri` | `originalUri(doc_id)` | 그대로 |
| `original.available` | 없음 | **추가**: `raw_text`가 있으면 true. 화면의 원문 링크 3개는 `uri && available`일 때만 그린다 |

`announcement_doc`는 바꾸지 않는다.

### 2.6 화면 보기 설정 — 브라우저 저장 (DB 아님)

| 키 | 값 | R2 |
|---|---|---|
| `ypm.calView` | `month` / `list` | R2-2 |
| `ypm.theme` | `light` / `dark` | R2-10 (1차부터 있음) |
| `ypm.check.<policyId>` | 서류 체크 상태 | R2-3 |

## 3. 기존 데이터 보존 방법

자세한 근거는 [research.md R-205](./research.md#r-205-테이블-변경과-기존-데이터-보존).

1. **변경은 멱등 구문만**: `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE … ADD COLUMN IF NOT EXISTS … DEFAULT …`, `CREATE OR REPLACE VIEW`. 열 삭제·이름 변경·형식 축소는 하지 않는다.
2. **적용 전 백업**: `mysqldump --single-transaction ABC9pioneer12`. 접속 정보는 `backend/.env`에서 읽는다. 백업 파일은 커밋하지 않는다.
3. **적용**: `cd backend && npx tsx db/apply.ts` (옵션 없음). **`--reset` 금지** — 모든 YPM 테이블을 지운다.
4. **적용 후 확인**: 주요 테이블 행 수가 적용 전과 같은지 본다(`app_user`, `user_profile`, `mydata_consent`, `mydata_value`, `match_result`, `calendar_event`, `self_income`).
5. **기존 행 채우기**: 새 열은 `DEFAULT`로 채운다(`value_source`='마이데이터'). 별도 UPDATE가 필요하면 범위를 WHERE로 좁히고 실행 전후 건수를 기록한다.
6. **되돌리기**: 새 열·테이블은 남겨 둔 채 코드만 이전 커밋으로 되돌린다. 데이터가 손상됐을 때만 백업에서 복원한다.
7. **운영 DB에서 쓰면 안 되는 명령**: `./check_project.sh seed`와 `npm run db:reset`은 `apply.ts --reset` + 시드라서 **모든 YPM 테이블을 지우고 다시 만든다.** 2차 배포 절차에서는 쓰지 않는다. `npm run db:seed`만 따로 돌려도 시연 데이터가 사용자 데이터와 섞이므로 쓰지 않는다. 관리자 비밀번호 교체(R2-8)는 이미 끝났다.
