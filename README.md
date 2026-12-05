# 청년정책매칭플랫폼

흩어진 청년 정책 공고를 모아 자격요건을 정리하고, 내 조건으로 받을 수 있는 혜택을 찾아 마감까지 챙겨 주는 서비스입니다.

- 서비스: https://p12.sumzip.com
- 설계: `design/`, 명세·작업: `specs/001-youth-policy-matching/`

## 실행

```bash
./check_project.sh start     # 시작 (필요하면 의존성 설치·프론트 빌드)
./check_project.sh stop      # 중지
./check_project.sh restart   # 재시작
./check_project.sh status    # 프로세스·로컬·도메인 점검 (기본값)
./check_project.sh logs 50   # 최근 로그
./check_project.sh seed      # DB 초기화 + 시드 (기존 데이터 삭제)
```

```
https://p12.sumzip.com ─(외부 nginx)→ :9512 frontend (vite preview, frontend/dist)
                                          └─ /api/* → :9532 backend (Express) → MariaDB
```

처음 설치할 때는 `backend/.env.example`을 `backend/.env`로 복사하고 DB 접속 정보를 채웁니다. `.env`는 git에 올리지 않습니다.

## 코드 품질

```bash
cd backend   # 또는 frontend
npm run lint          # ESLint 검사
npm run lint:fix      # 자동 수정 가능한 항목 수정
npm run format        # Prettier 로 서식 정리
npm run format:check  # 서식 검사 (CI 에서 실행)
```

## 테스트 계정 (시드)

| 역할 | 아이디 | 비밀번호 | 첫 화면 |
|---|---|---|---|
| 운영자(관리자) | `admin` / `ops` | 공개하지 않음 (`backend/.env`의 `SEED_ADMIN_PASSWORD`) | 수집 모니터 S0 · 사용자·역할 · 권한 관리 · 감사 로그 |
| 행정 전문가 | `expert` / `expert2` | `expert1234!` | 검수 워크벤치 S6 |
| 제휴사 | `partner`(충남) · `partner2`(대전) · `bank`(금융사) | `partner1234!` | 제휴 성과 S7 |
| 청년 | `demo` | `demo1234!` | 내 혜택 S3 |
| 청년 | `youth01` ~ `youth48` | `user1234!` | — |

시드 데이터 규모: 정책 37~38건(현행 룰셋: 검증됨 약 28 · 검증 필요 약 4 · 보류 약 5. 마지막 실제 수집 1회가 무작위라 건수가 조금 달라짐), 청년 49명(G2 차단 3명), 마이데이터 동의 18건, 매칭 1,400여 건, 캘린더 일정 160건, 수집 실행 이력 14일, 검수 과제 50건, 보정 규칙(G4) 2건, 비식별 활동 900건, 제휴 요청 6건·캠페인 4건. 게이트 G0~G5마다 사례가 하나 이상 있습니다.

## RBAC

- 역할: `운영자`(관리자), `전문가`, `제휴사`, `청년`. 권한 16개 (`rbac_role`, `rbac_permission`, `rbac_role_permission`)
- 백엔드는 매 요청마다 DB에서 사용자 역할을 읽고 `requirePerm()`으로 확인합니다. 역할을 바꾸면 바로 적용됩니다.
- 프론트는 라우트 `meta.perm`과 메뉴를 같은 권한으로 거릅니다.
- 운영자는 **사용자·역할** 화면에서 역할 부여·계정 활성화를, **권한 관리** 화면에서 역할별 권한 매트릭스를 편집합니다.

## 구조

```
backend/src/modules/  m00-trace(게이트·감사) m01-collect m02-extract m03-profile(인증) m04-mydata
                      m05-screening m06-explain m07-calendar m08-review m09-partner admin dashboard
backend/db/           schema.mariadb.sql(ypm_ddl.sql 변환본), apply.ts, seed/seed.ts
frontend/src/         views(S0~S7, HOME 대시보드, admin), components(C1~C5), styles(SD_05 토큰)
```
