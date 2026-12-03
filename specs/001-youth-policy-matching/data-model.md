# Data Model: 청년정책매칭플랫폼

**Plan**: [plan.md](./plan.md) · **원본 DDL**: `backend/db/schema.mariadb.sql` (설계 원본: `design/ypm_ddl.sql`)
**DBMS**: MariaDB (InnoDB, utf8mb4). 접속 정보는 `backend/.env` 참조

**설계 근거**: SD_03(영역 A~G, 원칙 D1~D6, §13 게이트 데이터, §14 IPO·UI→테이블), SD_04 §3(쓰기 소유)

테이블 34개를 영역 A~G와 RBAC로 나눴다. **굵은 이름**은 설계 DDL에 없고 design-review 보강으로 추가한 테이블이다. 컬럼 전체는 DDL을 기준으로 하고, 여기에는 판정·게이트·추적에 쓰이는 핵심 컬럼과 규칙만 적는다.

## 소유 모듈 (SD_04: 테이블 쓰기는 소유 모듈만)

| 모듈 | 소유 테이블 |
|---|---|
| M00 trace | `gate_event`, `audit_log` |
| M01 collect | `data_source`, `policy`, `announcement_doc`, `deadline_history`, **`collection_run`** |
| M02 extract | `eligibility_ruleset`, `eligibility_rule` |
| M03 profile | `app_user`, `user_profile` |
| M04 mydata | `mydata_consent`, `mydata_consent_scope`, `mydata_value`, `consent_access_log` |
| M05 screening | `match_result` |
| M06 explain | `policy_explanation`, `explanation_checklist_item` |
| M07 calendar | `calendar_event`, `notification_schedule`, **`user_notice`** |
| M08 review | `review_task`, `review_verdict`, `correction_rule` |
| M09 partner | `partner`, `partnership_request`, `demand_aggregate`, `campaign`, `performance_metric`, **`user_activity`** |
| admin | **`rbac_role`**, **`rbac_permission`**, **`rbac_role_permission`**, **`app_setting`** |

## ER 개요

```text
data_source 1─* policy 1─* announcement_doc 1─* eligibility_ruleset 1─* eligibility_rule
                  │                 │1                    │1 (current_key: 정책당 현행 1)
                  │                 └─1 policy_explanation 1─* explanation_checklist_item
                  ├─* deadline_history
                  └─* match_result *─1 app_user 1─1 user_profile
                         │1   (ruleset_id 고정)    │1
                         ├─* calendar_event 1─* notification_schedule
                         └─* review_task 1─* review_verdict 1─* correction_rule

app_user 1─* mydata_consent 1─* mydata_consent_scope
         1─* mydata_value (consent_id 종속)      1─* consent_access_log
         *─1 partner 1─* partnership_request 1─* demand_aggregate (app_user FK 없음)
                                              1─* campaign 1─* performance_metric
user_activity (사용자 FK 없음, 지역·연령대·고용형태만)
gate_event / audit_log  — 다형 대상(subject_type + subject_id)
```

## 영역 A: 수집·정형화

### policy
- 키: `(source_id, external_code)` UNIQUE. 수집 때 신규·변동을 식별하는 기준이다.
- `current_deadline`: **유일한 현재 마감**(F-11, FR-031). D-Day는 저장하지 않고 조회할 때 계산한다.
- `policy_status`: `수집 → 정형 → 반영`

### announcement_doc
- `revision_no`: 공고 판본. 수정 공고가 오면 새 행을 만든다.
- `collect_status`: `수집중 → 수집완료 | 수집실패`(실패하면 G0)

### eligibility_ruleset
- `(policy_id, version)` UNIQUE, `current_key = IF(is_current, policy_id, NULL)` UNIQUE → 정책당 현행 버전은 하나다(FR-011).
- `verification_status` 상태 전이 (FR-021, T102 결정 (A) 반영 2026-12-03):

```text
            conf ≥ 임계 && 필수(나이·거주·마감) 충족
 (추출) ─┬──────────────────────────────────────────▶ 검증됨 (queued_at=NULL, G1 없음. 정기 표본으로만 검수)
         │  conf < 임계 && 필수 충족(판정 가능)
         ├──────────────────────────────────────────▶ 검증필요 ── 전문가 '적합' ──▶ 검증됨
         │                                   (노출·배지·검수 큐 자동 등록, G1 없음)
         │  필수 누락 · 파싱 실패
         └──────────────────────────────────────────▶ 보류 ── G1 발생 ── 전문가 '적합' ──▶ 검증됨 (G1 해제)
                                                     (매칭 제외)
 전문가 '오매칭'(추출 오류) → 재추출(새 version, 위 규칙으로 다시 판정)
 보정 규칙 승인 · 전문가 직접 수정 → 새 version '검증됨'
 수정 공고 → 새 version is_current=TRUE, 이전 version is_current=FALSE (근거로 보존)
 '적합'·재추출·보정 반영은 M08이 이벤트(review.verified·review.reextract·correction.approved)를 보내고 M02가 수행한다 (T105)
```

- `confidence_score` 0~1, 임계는 `C.EXTRACT_CONFIDENCE_MIN`(0.75 [제안값])

### eligibility_rule
- `rule_type ∈ {나이, 소득, 거주, 가구원수, 고용형태, 주거형태}`(F-02로 확장), `comparator ∈ {>=, <=, =, IN}`
- `threshold_num` 또는 `threshold_text`, `evidence_text`(원문 근거 문장, FR-024)

### deadline_history
- 삭제 없이 누적한다(FR-007). `change_type ∈ {신규, 조기마감, 수정공고, 예산소진}`, `prev_deadline_date → deadline_date`

### collection_run (F-08)
- `run_status ∈ {진행중, 성공, 변동없음, 실패, 연기}`. 출처 단위로 기록한다. 재시도(`C.COLLECT_RETRY`)를 다 쓰면 `연기`로 남기고 G0(`subject_type='source'`)를 발생시킨다.

## 영역 B: 사용자·동의

### app_user
- `role` → `rbac_role`. `partner_id`는 제휴사 계정의 소속 조직이다(F-06).
- `email_enc`(AES-256-GCM), `email_hash`(HMAC, UNIQUE), `password_hash`(bcrypt)
- `promo_consent`: 제휴 홍보 수신 동의(F-05, FR-039). 기본값은 FALSE다.

### user_profile
- `birth_ym`('YYYY-MM')으로 나이를 다시 계산한다(F-14). `household_size ≥ 1`, `employment_type ∈ {재직, 구직, 학생, 기타}`
- `matchable_flag`(생성 컬럼)는 4항목이 모두 있을 때만 TRUE다 → G2(FR-014)

### mydata_consent / mydata_consent_scope / mydata_value / consent_access_log
- 동의 항목은 `{소득분위, 건보료, 주거형태}`, 기본값은 `agreed=FALSE`(FR-015)
- `valid_until` = 동의일 + `C.CONSENT_VALID_DAYS`(365 [제안값])
- `mydata_value`: `(user_id, scope_item)` UNIQUE, `value_enc`(암호문), `value_band`(화면 표시용)
- 상태 전이:

```text
미동의 ──(항목 선택 0개)──▶ G3 차단 ──[프로필만으로 계속]──▶ 폴백(프로필 매칭)
   └─(항목 ≥1 동의)──▶ 동의 ──전송요구──▶ 값 수신(동의 항목만 저장)
                        │
          전체/항목 철회   (유효기간 만료: 조회에서만 제외, 파기 미구현 → plan D-07)
                        ▼
         mydata_value 삭제 + match_result.sensitive_snapshot = NULL
         consent_access_log에는 행위만 기록(값 없음)
```

- 철회 이후 도착한 값은 저장하지 않는다(spec Edge Case).
- `v_mydata_masked`는 항목별 `revoked_at`과 `valid_until`까지 걸러서 마스킹 값만 보여 준다(F-04).

## 영역 C: 매칭·해설

### match_result
- `fit_result ∈ {적합, 부적합, 조건미확인}`(F-03). 데이터가 없어 판단할 수 없는 조건은 `unmet_conditions`에 적는다(FR-019).
- `ruleset_id`: 판정 당시 버전을 고정한다(FR-023).
- `cond_snapshot`(비민감 조건 JSON)과 `sensitive_snapshot`(민감 항목, 철회 시 파기)을 나눠 저장한다(F-04).
- `is_latest`: 재스크리닝하면 이전 행을 FALSE로 바꾸고 새 행을 추가한다.
- `v_match_with_verification.badge`: `검증됨 | 검증 필요 | 보류`(SC-004)

### policy_explanation / explanation_checklist_item
- `doc_id` UNIQUE → 공고 판본별로 재사용한다(FR-025). 판본이 바뀌면 새로 만든다.
- `gen_status='성공'`이면 `summary_text`가 반드시 있다(CHECK). 실패하면 '요약 미제공'과 원문 링크를 보여 준다(FR-026).

## 영역 D: 일정·알림

### calendar_event
- `event_type ∈ {서류준비, 신청마감}`. 서류준비 날짜는 마감 - `C.DOC_PREP_DAYS_BEFORE`(7 [제안값])다.
- `reg_target ∈ {외부, 인앱}`, `external_provider ∈ {Google, Apple}`
- `reg_status`: `등록 | 인앱대체(외부 실패 폴백, FR-028) | 실패 | 취소`
- `prev_event_date`: 마감이 바뀌면 "D-12 → D-5"처럼 변경 전후를 보여 주는 데 쓴다(FR-030).

### notification_schedule
- 단계는 마감 `C.NOTIFY_STAGES = [7, 3, 1, 0]`일 전 [제안값]이다. `noti_status`: `설정됨 → 발송 | 취소`
- 마감·취소된 정책에 남은 알림은 `취소`로 바꾼다(FR-029). 변동 때 다시 보내는 알림은 `change_flag=TRUE`다.

### user_notice (F-13)
- 일정과 무관한 통지다. `notice_type ∈ {재스크리닝, 마감변동, 알림, 검증완료, 시스템}`

## 영역 E: 검수·환류

### review_task
- `sample_type ∈ {미검증큐, 정기표본}`. 표본율은 `C.SAMPLE_RATE`(5% [제안값])다.
- `task_status`: `미검증 → 검토중 → 보류 | 완료`
- `requested`: 운영자의 [검수 요청 보내기]. 자동 등록된 건을 재촉하는 표시다(F-15).

### review_verdict
- `verdict ∈ {적합, 오매칭, 보류}`. `오매칭`이면 `mismatch_reason`이 필수다(CHECK, FR-033).

### correction_rule
- `affected_policies`와 `affected_policy_cnt`로 영향 범위를 적는다(F-12).
- `approval_status`: `대기 → 승인`. 영향 정책이 2개 이상이면 G4로 승인 전까지 반영과 재스크리닝을 막는다(FR-035). 승인하면 대상 사용자를 비동기로 재스크리닝한다.

## 영역 F: 제휴·집계

- `partnership_request.request_type ∈ {타겟홍보, 중개}`. 지자체의 '중개' 요청은 거부한다(BR-BIZ-02).
- `demand_aggregate`: `(region, age_band, employment_type)` 세그먼트별 `sample_count`. `sample_count < C.ANON_THRESHOLD`(5 [제안값])이면 `below_threshold=TRUE`이고 수치를 제공하지 않는다 → G5(FR-037). **`app_user` FK는 없다.**
- `campaign.channel ∈ {B2G푸시, B2B추천중개}`(FR-038). 직접 판매 채널은 없다.
- `performance_metric.response_rate`와 `participation_rate`는 생성 컬럼이다.
- `user_activity` (F-10): 사용자 ID 없이 지역·연령대·고용형태와 행동(`조회, 해설, 일정등록, 캠페인반응, 캠페인참여`)만 남긴다.

## 영역 G: 공통 추적

### gate_event
- `gate_code ∈ G0~G5`, `subject_type ∈ {policy, ruleset, profile, consent, correction, aggregate, source}`(F-09)
- `released_at`이 NULL이면 열린 게이트다(`v_open_gate`). 해제할 때는 `release_actor`를 기록한다(FR-041).

| 게이트 | 발생 | 해제 주체 |
|---|---|---|
| G0 | 출처 응답 실패, 재시도 소진 | 시스템(다음 주기 자동 재개) |
| G1 | 룰셋 '보류' | 행정 전문가 판정만 |
| G2 | 프로필 필수 4항목 미비 | 사용자(입력 완료) |
| G3 | 마이데이터 동의 항목 0개 | 사용자(동의 또는 폴백) |
| G4 | 보정 규칙이 다른 정책에 영향 | 전문가 재검토 승인 |
| G5 | 세그먼트 표본이 임계 미만 | 시스템(표본 누적 후 재평가) |

### audit_log
- 민감정보 열람과 외부 반출(`external_export=TRUE`)을 기록한다(FR-046, FR-040). 보존기간은 `C.AUDIT_RETENTION_DAYS`(1095 [제안값])다.

## 뷰 7개

`v_verified_ruleset`, `v_match_with_verification`, `v_calendar_dday`, `v_collection_queue`, `v_review_queue`, `v_open_gate`, `v_mydata_masked`. 정의는 DDL 하단에 있다.

## SD_03·`ypm_ddl.sql` 대비 변경점

| 구분 | 설계 | 구현 | 근거 |
|---|---|---|---|
| DBMS 구문 | PostgreSQL (`INTEGER PK`, 부분 UNIQUE, 날짜 뺄셈) | MariaDB (`AUTO_INCREMENT`, 생성 컬럼 `current_key`, `DATEDIFF`) | F-17, R-03 |
| 트리거 3종 | BR-MYD-01, BR-CAL-02, G1 해제 | M04, M07, M02 서비스 로직 | plan A-05 |
| `eligibility_rule.rule_type` | 나이·소득·거주 | + 가구원수·고용형태·주거형태 | F-02 |
| `match_result.fit_result` | 적합·부적합 | + 조건미확인 | F-03 |
| `match_result` 스냅샷 | `cond_snapshot` 하나 | `cond_snapshot` + `sensitive_snapshot`(철회 시 파기) | F-04 |
| `v_mydata_masked` | 동의 전체 상태만 확인 | 항목별 `revoked_at`·`valid_until`까지 거름 | F-04 |
| `app_user` | 인증 항목 없음, 제휴 조직 연결 없음 | `password_hash`, `email_hash`, `partner_id`, `promo_consent` | F-14, F-06, F-05 |
| `user_profile.age` | 숫자로 저장 | + `birth_ym`(나이 재계산) | F-14 |
| `policy.current_deadline` | 마감 원천 3곳 | 현재 마감 하나 | F-11 |
| `gate_event.subject_type` | 5~6종 | + `source` | F-09 |
| `correction_rule` | 건수만 | + 대상 정책·규칙·영향 목록 | F-12 |
| `calendar_event.prev_event_date` | 없음 | 변동 전후 표시 | SD_03 §12 경로 2 |
| 신규 테이블 | — | `collection_run`(F-08), `user_activity`(F-10), `user_notice`(F-13), `rbac_*` 3개, `app_setting`(T110: 운영 설정 덮어쓰기, 기본값은 코드) | design-review, plan D-08 |
| 쓰기 소유 | `app_user`=M03, `match_result`=M05 | 예외 없음(2026-12-02). admin은 M03 `updateAccount`, M04 철회·만료는 M05 `purgeSensitive`를 같은 트랜잭션에서 호출 | plan A-01, T107·T108 |
