import { addDays, ymd } from '../../../common/dday.js';
import { CATALOG, UPCOMING, rawText, type Announcement } from './catalog.js';

export interface FetchedItem {
  a: Announcement;
  deadline: string;
  rawText: string;
  rawUri: string;
  budgetRate: number | null;
}
export interface Connector {
  sourceType: Announcement['sourceType'];
  fetch(known: Map<string, string | null>): Promise<FetchedItem[]>;
}

/** 실제 API 키가 있으면 실제 커넥터로 교체 (env: ONTONG_API_KEY 등). 지금은 모의 응답 */
function mock(sourceType: Announcement['sourceType']): Connector {
  return {
    sourceType,
    async fetch(known) {
      await new Promise((r) => setTimeout(r, 200));
      if (Math.random() < 0.12) throw new Error(`${sourceType} API 응답 시간 초과 (HTTP 504)`);
      const today = new Date();
      const out: FetchedItem[] = [];
      const mk = (a: Announcement, deadline: string, budgetRate: number | null = null): FetchedItem => ({
        a,
        deadline,
        budgetRate,
        rawText: rawText(a, deadline, ymd(addDays(today, -14))),
        rawUri: `https://data.example.go.kr/${sourceType}/${a.externalCode}.${a.fileType.toLowerCase()}`,
      });
      // 기존 공고: 일부 조기마감·예산소진 변동
      for (const a of CATALOG.filter((x) => x.sourceType === sourceType)) {
        const cur = known.get(a.externalCode);
        if (cur === undefined) continue;
        if (cur && Math.random() < 0.08) {
          const d = addDays(cur, -Math.ceil(Math.random() * 5));
          if (d > today) out.push(mk(a, ymd(d), Math.random() < 0.5 ? 90 + Math.round(Math.random() * 10) : null));
        }
      }
      // 신규 공고: 아직 없는 UPCOMING 중 최대 1건
      const fresh = UPCOMING.filter((x) => x.sourceType === sourceType && !known.has(x.externalCode));
      if (fresh.length && Math.random() < 0.6) out.push(mk(fresh[0], ymd(addDays(today, fresh[0].deadlineOffset))));
      return out;
    },
  };
}

export const connectors: Connector[] = [mock('온통청년'), mock('보조금24'), mock('공공데이터포털')];
