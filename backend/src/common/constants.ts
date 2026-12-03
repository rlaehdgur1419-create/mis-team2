/**
 * 운영 상수 (SD_04 §9 #6, T098). 설계서가 미정으로 둔 값은 [제안값]이며 출시 전 확정이 필요하다.
 */
export const C = {
  /** 추출 신뢰도: 이 값 이상 + 필수항목 충족 → 검증됨, 미만(필수 충족) → 검증필요(검수 큐), 필수 누락 → 보류(G1) [제안값] */
  EXTRACT_CONFIDENCE_MIN: 0.75,
  /** 정기 표본율: 매칭 결과 중 검수 표본으로 뽑는 비율 [제안값] */
  SAMPLE_RATE: 0.05,
  /** 비식별 임계: 세그먼트 표본이 이 값 미만이면 G5 [제안값] */
  ANON_THRESHOLD: 5,
  /** 마이데이터 동의 유효기간(일) [제안값] */
  CONSENT_VALID_DAYS: 365,
  /** 알림 단계(마감 n일 전) [제안값] */
  NOTIFY_STAGES: [7, 3, 1, 0],
  /** 서류 준비 마일스톤: 마감 n일 전 [제안값] */
  DOC_PREP_DAYS_BEFORE: 7,
  /** 수집 재시도 횟수 */
  COLLECT_RETRY: 2,
  /** 감사 로그 보존기간(일) [제안값] */
  AUDIT_RETENTION_DAYS: 1095,
  PRIORITY_REGIONS: ['충남', '대전', '세종'],
} as const;

export const ROLES = ['청년', '전문가', '운영자', '제휴사'] as const;
export type Role = (typeof ROLES)[number];
