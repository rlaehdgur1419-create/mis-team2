### 5.1 UC1 정책공고 수집·실시간 DB 반영

> **쉽게 말하면** — 로봇이 정해진 시간마다 '온통청년'·'보조금24' 같은 사이트를 돌며 새 청년 정책 공고를 긁어오고, 예산 소진이나 조기 마감처럼 바뀐 상태까지 데이터베이스에 바로바로 반영합니다.

| 속성 | 내용 |
|---|---|
| 유스케이스 ID | UC1 |
| 유스케이스명 | 정책공고 수집·실시간 DB 반영 |
| 주액터 | 수집 스케줄러 `[추론]` |
| 부액터 | 공공데이터원(온통청년·보조금24·공공데이터포털) |
| 설명 | 지역별·전국 정책 공고와 변동 정보를 주기적으로 크롤링하여 DB에 실시간 반영한다 |
| 우선순위 | High |
| 사전조건 | 대상 공공데이터원 목록과 수집 규칙이 등록되어 있다 |
| 사후조건 | 신규/변동 공고가 DB에 저장되고 마감 이력이 갱신된다 |
| 트리거 | 수집 주기 도래(자료 없음 — 확인 필요: 주기 수치) |
| 기본흐름 | 아래 표 |
| 대체흐름 | A1 |
| 예외흐름 | E1·E2 |
| 업무규칙 | BR-COL-01·02 |
| 가정·제약 | 지자체별 공고 양식이 비표준(비정형)이다 — Intent [핵심 장벽] 1 |
| 비고 | Intent [핵심 활동] 1 · Intent [핵심 이네이블러] 3. 수집 완료 시 UC2를 «include» 호출 |

**기본흐름**

| 단계 | 액터 행위 | 시스템 행위 |
|:--:|---|---|
| 1 | 스케줄러가 수집 주기 도래로 수집을 개시한다 | 수집 대상 목록을 로드한다 |
| 2 | — | 공공데이터원에 공고 목록을 요청한다 |
| 3 | 공공데이터원이 공고·변동 데이터를 반환한다 | 신규/변동분을 식별한다 |
| 4 | — | UC2(자격요건 추출)를 호출한다 «include» |
| 5 | — | 공고·마감 이력을 DB에 반영한다 |

**대체흐름**
A1. 변동분이 없으면 4단계를 건너뛰고 수집 로그만 기록한다.

**예외흐름**
E1. 공공데이터원 응답 실패/타임아웃 → 재시도 후 실패 시 다음 주기로 연기하고 장애 로그를 남긴다. 근거 Intent [핵심 장벽] 2.
E2. 예산 소진·조기 마감 등 급변 공고 감지 → 우선순위로 즉시 반영하고 캘린더 갱신을 유발한다. 근거 Intent [핵심 장벽] 2.

**업무규칙 (§6)**

| ID | 규칙 | 근거 |
|---|---|---|
| BR-COL-01 | 수집 대상은 충남·대전·세종 우선, 전국 공공데이터 포함 | Intent [핵심 활동] 1 |
| BR-COL-02 | 조기 마감·예산 소진 변동은 실시간 DB 반영 | Intent [핵심 이네이블러] 3 |

@startuml uc_청년정책매칭플랫폼_01_uc
skinparam backgroundColor #F3F1EB
skinparam shadowing false
left to right direction
title UC1 정책공고 수집·실시간 DB 반영 — UseCase

actor "수집 스케줄러" as Sched
actor "공공데이터원" as Pub
rectangle "청년정책매칭플랫폼" {
  usecase "UC1 정책공고 수집·DB 반영" as U1
  usecase "UC2 자격요건 자동추출" as U2
}
Sched --> U1
Pub --> U1
U1 ..> U2 : <<include>>
@enduml

@startuml seq_청년정책매칭플랫폼_01
skinparam backgroundColor #F3F1EB
skinparam shadowing false
title UC1 — Sequence

actor "수집 스케줄러" as Sched
participant "수집 파이프라인" as Pipe
participant "공공데이터원" as Pub
participant "자격추출(UC2)" as Ext
database "정책 DB" as DB

Sched -> Pipe : 1. 수집 개시
Pipe -> Pub : 2. 공고 목록 요청
Pub --> Pipe : 3. 공고·변동 데이터 (E1 실패 시 재시도)
Pipe -> Ext : 4. 자격요건 추출 호출 <<include>>
Ext --> Pipe : 추출 결과
Pipe -> DB : 5. 공고·마감 이력 반영 (E2 급변 우선반영)
@enduml