# Verification: 청년정책매칭플랫폼 2차 개선

**Feature**: `002-youth-policy-r2` | **Tasks**: [tasks.md](./tasks.md) | **절차**: [quickstart.md](./quickstart.md)

계정 이름은 적고 비밀번호는 적지 않는다. DB 접속 정보는 `backend/.env`에서만 읽는다.

## (1) 배포 전 기준선

확인 일시: 2026-12-05 12:58~13:00 (KST)

| 작업 | 항목 | 결과 |
|---|---|---|
| T003 | DB 백업 | `backup/ypm-20261205-1258.sql` (테이블 35, 뷰 7, 7,843행, 4.5 MiB). 이 환경에 `mysqldump`가 없어 `backend/scripts/backup-db.ts`(mysql2)로 만들었다. git 무시 확인 |
| T003 | 행 수 | app_user 57 · user_profile 47 · mydata_consent 26 · mydata_value 49 · match_result 4,249 · calendar_event 168 · self_income 1 |
| T004 | 정적 검사 | backend `lint`·`typecheck`(tsc) 통과, frontend `lint`·`typecheck`(vue-tsc) 통과 — 오류·경고 0 |
| T005 | 서비스 | `check_project.sh status` 전부 ✓ (frontend :9512, backend :9532, 로컬·프록시·도메인 200, SPA 라우팅 200) |
| T005 | curl | `/` 200 · `/api/health` 200 · `/api/announcements/1/original` 200 · `/api/dashboard/ops` 401 |
| T006 | 기준 중위소득 | 백엔드·프론트 1~6인 금액 일치 |

## (2) 남은 작업(W1~W4) 결과

## (3) R2별 수용 기준 확인

## (4) 비회귀 조건 NR-01~NR-23

| NR | 확인 방법 | 결과 | 비고 |
|---|---|---|---|

## (5) 배포·접속 확인
