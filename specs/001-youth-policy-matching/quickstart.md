# Quickstart: 청년정책매칭플랫폼

**Plan**: [plan.md](./plan.md) · 운영 명령은 저장소 루트 `README.md`, 검증 결과는 [verification.md](./verification.md)에 있다.

## 1. 준비

- Node.js 20, npm
- MariaDB 접속 권한 (팀 DB)
- `backend/.env`: `backend/.env.example`을 복사해 값을 채운다. **이 파일은 git에 올리지 않는다.**

```bash
cp backend/.env.example backend/.env
# DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME : 팀 DB 접속 정보
# JWT_SECRET, ENCRYPTION_KEY                           : openssl rand -hex 32 로 각각 생성
# CORS_ORIGIN                                          : 프론트 주소 (쉼표 구분)
# ANTHROPIC_API_KEY (선택)                             : 비우면 규칙 기반 추출·해설
# COLLECT_CRON                                         : 수집 주기 (기본 6시간)
```

`ENCRYPTION_KEY`를 바꾸면 이미 저장한 암호문(이메일, 마이데이터)을 복호화할 수 없다. 운영 중에는 바꾸지 않는다.

## 2. DB 스키마와 시드

```bash
cd backend && npm install
npm run db:apply    # 멱등 스키마 적용 (테이블 34 · 뷰 7 · 인덱스). 기존 데이터 유지
npm run db:seed     # RBAC · 출처 · 정책 · 데모 계정 · G0~G5 사례
# 또는 처음부터 다시: npm run db:reset   (기존 데이터 삭제)
```

## 3. 실행

**개발**

```bash
cd backend  && npm run dev   # :9532, tsx watch
cd frontend && npm install && npm run dev   # :9512, /api → :9532 프록시
```

**운영 (호스트 직접 실행)**

```bash
./check_project.sh start     # 프론트 빌드 → 백엔드 → 프론트 → 도메인 점검
./check_project.sh status
./check_project.sh logs 50
```

**컨테이너 (대안, 미검증: plan P-05)**

```bash
docker compose up --build    # backend/.env 를 env_file 로 사용
```

## 4. 확인

```bash
curl -s localhost:9532/api/health        # { ok: true, db: "up" }
```

데모 계정(역할별)은 `README.md`의 '테스트 계정' 표를 쓴다. 공개 저장소에 올리기 전에 처리 방안을 정해야 한다(plan P-03 관련).

### 스토리별 최소 검증 (verification.md와 같은 시나리오)

| 스토리 | 계정 | 절차 | 기대 결과 |
|---|---|---|---|
| US1 | 청년 | `/profile`에서 가구원 수를 비우고 저장 | 422 `GATE_G2`, 차단 블록, [해당 항목으로 이동] |
| US1 | 청년 | 4항목 저장 → `/screening` | 적합·조건미확인, 검증됨·검증 필요 배지, D-Day |
| US2 | 운영자 | `/ops/collection` | 활성 차단 맨 위, 보류 건 G1, 출처 실패 G0, 수동 수집 버튼 없음 |
| US3 | 전문가 | `/expert/review`에서 오매칭을 사유 없이 저장 | 400 `REASON_REQUIRED` |
| US3 | 전문가 | 보류 룰셋을 '적합'으로 판정 | 검증됨, G1 해제, 재스크리닝 통지 |
| US3 | 전문가 | 공유 규칙 보정 미리보기 | 영향 정책 목록, G4, 승인 전 반영 잠금 |
| US4 | 청년 | 결과에서 [캘린더에 담기](Google) | 서류준비·신청마감 2건. 외부 실패 시 '인앱대체' 통지 |
| US5 | 청년 | `/mydata`에서 항목 없이 연동 | 422 `GATE_G3`, [프로필만으로 계속] |
| US5 | 청년 | 동의 → 철회 | 마스킹 값만 보임. 철회 후 값과 민감 스냅샷 삭제, 이력 유지 |
| US6 | 청년 | 해설 두 번 요청 | 두 번째 `reused=true`. 스캔본은 '요약 미제공' + 원문 링크 |
| US7 | 제휴사 | 표본이 적은 세그먼트 요청 | 수치 없이 "표본 부족 — 수치 비공개", G5 |
| 공통 | 비로그인 | `/api/collection/dashboard` | 401 |

## 5. 품질 점검 (CI와 동일)

```bash
cd backend  && npm run format:check && npm run lint && npm run typecheck
cd frontend && npm run format:check && npm run lint && npm run build
```

## 6. 운영 상수 변경

관리자로 로그인해 **운영 설정**(`/admin/settings`, 권한 `admin:roles`)에서 바꾼다. 저장하면 재시작 없이 바로 적용되고 감사 로그에 남는다. [기본값]은 원래 값으로 되돌린다.

- 대상: 추출 신뢰도 임계, 표본율, 비식별 임계, 동의 유효기간, 알림 단계, 서류 준비 일정, 수집 재시도, 감사 보존기간, 우선 수집 지역
- 기본값은 `backend/src/common/constants.ts`의 [제안값]이다. 바꾼 값만 `app_setting` 테이블에 저장한다.
- 다른 인스턴스는 60초 안에 새 값을 읽는다.
- 수집 주기(`COLLECT_CRON`)는 스케줄러 등록 시점에 쓰므로 `backend/.env`에서 바꾸고 재시작한다.
- 값 확정은 결정 주체 승인이 필요하다(tasks T111).

API: `GET /api/admin/settings`, `PUT /api/admin/settings/{key}` `{ "value": … }`, `DELETE /api/admin/settings/{key}`
