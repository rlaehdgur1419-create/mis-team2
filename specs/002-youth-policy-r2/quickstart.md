# Quickstart: 2차 개선 배포·검증

**Feature**: `002-youth-policy-r2` | **Date**: 2026-12-05 | **Plan**: [plan.md](./plan.md)

1차 [quickstart.md](../001-youth-policy-matching/quickstart.md)의 설치·실행 절차는 그대로다. 여기서는 2차 배포와 확인 절차만 적는다.

## 0. 배포 조건 (1차와 같음)

| 항목 | 값 |
|---|---|
| 도메인 | https://p12.sumzip.com (외부 nginx, HTTPS) |
| 프론트엔드 | `:9512` — `vite preview`로 `frontend/dist` 제공, `/api/*`는 백엔드로 중계 |
| 백엔드 | `:9532` — Express (`tsx src/server.ts`) |
| DB | MariaDB `ABC9pioneer12` |
| 접속 정보·비밀값 | `backend/.env`에만 있음(커밋 안 함). 이 문서와 명령줄에 쓰지 않는다 |

## 1. 배포 전 백업

이 서버에는 `mysqldump`가 없어서 Node(mysql2) 백업 스크립트를 쓴다. 접속 정보는 `backend/.env`에서만 읽고 출력하지 않는다.

```bash
cd /Users/pioneer12/project2602mis/backend
npx tsx scripts/backup-db.ts            # ../backup/ypm-YYYYMMDD-HHMM.sql + 행 수 출력
npx tsx scripts/backup-db.ts --counts   # 행 수만 (적용 전후 비교용)
```

`backup/`은 `.gitignore`에 있다. 복원은 이 파일을 MariaDB 클라이언트로 실행한다(테이블을 DROP 후 다시 만든다). `mysqldump`가 있는 서버라면 `mysqldump --single-transaction --routines ABC9pioneer12`를 써도 된다.

## 2. 스키마 적용 (변경이 있을 때만)

남은 2차 작업에는 스키마 변경이 없다. 앞으로 변경이 생기면:

```bash
cd /Users/pioneer12/project2602mis/backend
npx tsx db/apply.ts          # 멱등. 옵션 없이 실행
```

> ⛔ 운영 DB에서 `npx tsx db/apply.ts --reset`, `npm run db:reset`, `./check_project.sh seed`를 쓰지 않는다. 모든 YPM 테이블을 지운다.

적용 뒤 §1의 행 수를 다시 재서 같은지 확인한다.

## 3. 빌드·재시작·상태 확인

```bash
cd /Users/pioneer12/project2602mis
(cd backend && npm run lint && npm run typecheck)
(cd frontend && npm run lint && npm run typecheck)
./check_project.sh restart   # 의존성 → 프론트 빌드 → 백엔드 9532 → 프론트 9512 → 도메인 점검
./check_project.sh status
```

`status`에서 `backend /api/health`, `frontend /api 프록시 (9512 → 9532)`, 도메인 응답이 모두 200이어야 한다.

## 4. 남은 작업 확인 절차

### 4.1 R2-6 원문 링크 (FR-206, SC-205)

1. 전수 확인 스크립트(plan T2-12에서 만듦):

   ```bash
   cd /Users/pioneer12/project2602mis/backend
   npx tsx scripts/check-original-links.ts https://p12.sumzip.com
   ```

   기대: 현재 판본이 있는 정책 전부 `200`, 실패 0건. 결과를 `verification.md`에 붙인다.
   (2026-12-05 수동 확인: 42건 모두 200, 현재 판본이 없는 정책은 37번 1건)

2. 브라우저 재현(새로고침 후): 청년 테스트 계정으로 해설 화면 3곳('원문 공고 파일', '원문 공고 열기', '원문 파일')을 정책 5개 이상에서 누른다. 휴대폰 브라우저 1종을 포함한다.
3. 원문 없는 경우: 개발 DB에서 해설 응답의 `original.available=false`인 정책(또는 `raw_text`를 비운 시험 정책)으로 링크 3개가 모두 숨겨지거나 '원문 없음'으로 보이는지 본다.
4. 해설 404: `/explain/37`로 들어가 오류 문구 대신 '해설 준비 중' 안내가 보이는지 본다.

### 4.2 R2-10 다크 모드 (FR-210, SC-210)

1. 토큰 대비 계산(plan T2-21에서 만듦):

   ```bash
   cd /Users/pioneer12/project2602mis/frontend
   node scripts/check-contrast.mjs
   ```

   기대: 모든 쌍이 기준 이상(단계 1.2, 테두리·UI 3.0, 글자 4.5), 실패 0건.
2. 브라우저: 헤더의 테마 버튼으로 다크 모드를 켜고 홈, S3 결과, S4 해설, S5 캘린더, 로그인 창, 운영 화면(S0)을 차례로 본다. 확인 항목: 카드와 바탕 구분, 입력란·표 테두리, 주 버튼 글자('신청하러 가기'), D-Day·배지·캘린더 범례, 차단 블록과 우회 안내 구분(NR-21).
3. SD_05 스타일가이드 HTML의 다크 색표 값이 `tokens.css`와 같은지 본다.

### 4.3 R2-11 결과 카드·근거 드로어 안내 버튼 (FR-211a)

`youth36`으로 결과 화면에서 '내 소득분위 신청 가능' 카드와 '소득 조건 제약' 카드의 'ⓘ 소득분위 안내'를 누른다. 근거 드로어의 '소득: N분위 이하' 옆 버튼도 누른다. 기대: 같은 안내 창이 열리고, 내 구간 강조와 정책 조건 해당 줄 표시가 보인다.

### 4.4 R2-14 경고창 (FR-214f·g)

`youth36`(소득 제약 5건)으로:

| # | 위치 | 조작 | 기대 |
|---|---|---|---|
| 1 | 제약 정책 해설 — 요약 카드 '신청하러 가기' | 누름 → '계속' | 경고창 → 신청 사이트 새 창 |
| 2 | 같은 버튼 | 누름 → '확인' | 창만 닫힘, 이동 없음 |
| 3 | 같은 버튼 | 누름 → Esc | 창만 닫힘 |
| 4 | 같은 버튼 | 누름 → 바깥 클릭 | 창만 닫힘 |
| 5 | 서류 단계·원문 단계의 신청 버튼 | 누름 | 경고창 |
| 6 | 근거 드로어 '신청 페이지' | 누름 | 경고창 |
| 7 | 제약 없는 정책의 '신청하러 가기' | 누름 | 경고창 없이 바로 새 창 |

시험 계정의 연소득을 바꿨다면 끝나고 삭제해 원래 상태로 되돌린다.

## 5. 비회귀 확인 (NR-01~NR-23)

명세의 [비회귀 조건 표](./spec.md#비회귀-조건--1차-기능-중-깨지면-안-되는-것-mandatory)를 순서대로 확인한다. 1차 [verification.md](../001-youth-policy-matching/verification.md)의 스토리별 절차를 재사용하고, 2차에서 위험한 지점(표의 4번째 열)을 먼저 본다. 결과는 `specs/002-youth-policy-r2/verification.md`에 NR 번호별로 남긴다.

빠른 점검(서버 쪽):

```bash
# 비로그인 운영 지표 차단 (NR-02)
curl -s -o /dev/null -w "%{http_code}\n" https://p12.sumzip.com/api/dashboard/ops          # 401 기대
# 원문 페이지 공개, 없는 번호는 안내 404 (FR-206a)
curl -s -o /dev/null -w "%{http_code}\n" https://p12.sumzip.com/api/announcements/1/original     # 200
curl -s -o /dev/null -w "%{http_code}\n" https://p12.sumzip.com/api/announcements/99999/original # 404
# 배포 화면 파일·저장소에 예전 데모·관리자 비밀번호 없음 (FR-208b·d, SC-202)
# 예전 값은 문서에 쓰지 않고, 바꾸기 전 커밋(a61bd09^)의 README에서 셸 변수로만 꺼낸다.
OLD_PWS=$(git show a61bd09^:README.md | grep "운영자(관리자)" | grep -oE "\`[^\`]+!\`" | tr -d "\`" | paste -sd"|" -)
grep -lE "$OLD_PWS" frontend/dist/assets/*.js || echo "0건"    # "0건" 기대
git grep -lE "$OLD_PWS" || echo "0건"                         # "0건" 기대
```

## 6. 기준 중위소득 값 일치 확인 (R-207)

```bash
cd /Users/pioneer12/project2602mis
# 1~6인 가구 금액(파일에서 처음 나오는 6개)만 비교한다. 프론트 파일에는 안내 문구용 다음 해 금액이 더 있다.
diff <(grep -oE '[0-9]{1,3}(_[0-9]{3})+|[0-9]{7,}' backend/src/common/medianIncome.ts | tr -d _ | head -6) \
     <(grep -oE '[0-9]{1,3}(_[0-9]{3})+|[0-9]{7,}' frontend/src/data/medianIncome.ts | tr -d _ | head -6) && echo "금액 일치"
```

2026-12-05 확인: 일치.

매년 1월 갱신 때 두 파일을 함께 바꾸고 이 확인을 다시 한다.
