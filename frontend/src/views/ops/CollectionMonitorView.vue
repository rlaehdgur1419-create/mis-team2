<script setup lang="ts">
/**
 * S0 수집 모니터 (운영자 전용, UC1·UC2, FR-012·013).
 * 최상단 활성 차단(없으면 '조치 필요 없음') → KPI → 파이프라인 → 출처 → 지역 → 급변 → 최근 공고 → 실행·게이트 이력.
 * 수동 실행·주기 편집·G1 직접 해제 버튼은 두지 않는다 (G1은 «검수 요청 보내기»만).
 */
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import { get, post } from '@/api/client';
import { toast } from '@/stores/toast';
import GateBlock from '@/components/GateBlock.vue';
import VerifyBadge from '@/components/VerifyBadge.vue';
import BarChart from '@/components/BarChart.vue';

const d = ref<any>(null);
const err = ref('');
let timer: any;
async function load() {
  try {
    d.value = await get('/collection/dashboard');
    err.value = '';
  } catch (e: any) {
    err.value = e.message;
  }
}
onMounted(() => {
  load();
  timer = setInterval(load, 30_000);
});
onBeforeUnmount(() => clearInterval(timer));

const stage = (s: string) => d.value?.pipeline.find((p: any) => p.stage === s)?.cnt ?? 0;
const ver = (s: string) => d.value?.verification.find((p: any) => p.status === s)?.cnt ?? 0;
const maxReg = computed(() => Math.max(1, ...(d.value?.regions ?? []).map((r: any) => r.cnt)));
const chart = computed(() =>
  (d.value?.daily ?? []).map((x: any) => ({ label: x.day, values: [Number(x.new_cnt), Number(x.changed_cnt), Number(x.failed_cnt)] })),
);
async function request(g: any) {
  await post('/reviews/request', { rulesetId: g.subject_id, cancel: !!g.requested });
  toast(g.requested ? '검수 요청을 취소했어요' : '행정 전문가에게 검수를 요청했어요');
  load();
}
const STATE: Record<string, string> = { 정상: 'ok', 지연: 'warn', 실패: 'gate' };
const RUN: Record<string, string> = { 성공: 'ok', 변동없음: '', 연기: 'gate', 실패: 'gate', 진행중: 'info' };
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="t1">수집 모니터 <span class="chip mono">S0</span></h1>
        <p>공고 수집·자격요건 정형화 현황이에요. 수집은 스케줄러가 정해진 주기로 실행해요.</p>
      </div>
      <div v-if="d" class="row">
        <span class="counter" :class="{ warn: d.kpi.unverified_cnt }"
          >미검증 <b>{{ d.kpi.unverified_cnt }}</b></span
        >
        <span class="counter" :class="{ gate: d.kpi.failed_cnt }"
          >수집 실패 <b>{{ d.kpi.failed_cnt }}</b></span
        >
        <span class="counter"
          >보류 <b>{{ d.kpi.hold_cnt }}</b></span
        >
      </div>
    </div>
    <p v-if="err" class="fallback">↪ {{ err }}</p>
    <template v-if="d">
      <!-- 활성 차단 -->
      <section class="sec">
        <h2 class="t3" style="margin-bottom: 10px">활성 차단 {{ d.gates.length }}건</h2>
        <p v-if="!d.gates.length" class="ok-box">✓ 조치 필요 없음</p>
        <div class="grid g2">
          <template v-for="g in d.gates" :key="g.gate_event_id">
            <GateBlock
              v-if="g.gate_code === 'G1'"
              code="G1"
              :title="`추출 미검증 — ${g.subject_label ?? ''}`"
              :reason="g.reason"
              releaser="행정 전문가 검수 판정"
              other
              :requested="!!g.requested"
              action-label="검수 요청 보내기"
              no-focus
              @action="request(g)"
            >
              <span class="btn btn-locked btn-sm" aria-disabled="true">🔒 DB 자동 반영</span>
            </GateBlock>
            <GateBlock
              v-else
              code="G0"
              :title="`수집 실패 — ${g.subject_label ?? ''}`"
              :reason="g.reason"
              releaser="자동 (다음 주기 재개)"
              no-focus
            >
              <span class="cap">다음 주기로 연기됐어요 · 차단 시작 {{ g.raised_at }}</span>
            </GateBlock>
          </template>
        </div>
      </section>

      <!-- KPI -->
      <section class="grid g4 sec">
        <div class="card kpi">
          <span class="k">전체 공고</span><span class="v">{{ d.kpi.total }}</span
          ><span class="d">신청 가능 {{ d.kpi.open_cnt }}</span>
        </div>
        <div class="card kpi">
          <span class="k">오늘 신규</span><span class="v">{{ d.kpi.today_new }}</span
          ><span class="d">충남·대전·세종 우선 처리</span>
        </div>
        <div class="card kpi">
          <span class="k">7일 마감 변동</span><span class="v">{{ d.kpi.changed_7d }}</span
          ><span class="d">조기마감·예산소진·수정공고</span>
        </div>
        <div class="card kpi">
          <span class="k">미검증 룰셋</span><span class="v" style="color: var(--warn-fg)">{{ d.kpi.unverified_cnt }}</span
          ><span class="d">보류(G1) {{ d.kpi.hold_cnt }}건 포함</span>
        </div>
      </section>

      <!-- 파이프라인 -->
      <section class="card sec">
        <h3>파이프라인</h3>
        <div class="pipe">
          <div class="ps">
            <span class="cap">① 수집</span><b class="num">{{ stage('수집') }}</b
            ><span class="cap">원문 확보 대기</span>
          </div>
          <span class="pa">→</span>
          <div class="ps">
            <span class="cap">② 정형 (보류)</span><b class="num" style="color: var(--hold-fg)">{{ stage('정형') }}</b
            ><span class="cap">G1 검수 대기</span>
          </div>
          <span class="pa gate">▮ G1</span>
          <div class="ps">
            <span class="cap">③ 반영</span><b class="num" style="color: var(--accent)">{{ stage('반영') }}</b
            ><span class="cap">매칭 노출</span>
          </div>
          <div class="ps vs">
            <div class="row">
              <VerifyBadge status="검증됨" /><b class="num">{{ ver('검증됨') }}</b>
            </div>
            <div class="row">
              <VerifyBadge status="검증필요" /><b class="num">{{ ver('검증필요') }}</b>
            </div>
            <div class="row">
              <VerifyBadge status="보류" ops /><b class="num">{{ ver('보류') }}</b>
            </div>
          </div>
        </div>
      </section>

      <div class="grid g3 sec">
        <section class="card">
          <h3>출처별 상태</h3>
          <ul class="src">
            <li v-for="s in d.sources" :key="s.source_id">
              <div>
                <b>{{ s.name }}</b>
                <div class="cap">공고 {{ s.policy_cnt }} · 최근 {{ s.last_run_at ?? '-' }}</div>
              </div>
              <span class="chip" :class="STATE[s.source_state]">{{ s.source_state }}</span>
            </li>
          </ul>
        </section>
        <section class="card">
          <h3>지역 분포</h3>
          <div class="stack">
            <div v-for="r in d.regions" :key="r.region">
              <div class="row">
                <span>{{ r.region }}</span><span class="spacer" /><b class="num">{{ r.cnt }}</b>
              </div>
              <div class="bar"><i :style="{ width: (r.cnt / maxReg) * 100 + '%' }" /></div>
            </div>
          </div>
        </section>
        <section class="card">
          <h3>14일 수집 추이</h3>
          <BarChart
            :data="chart"
            :series="[
              { name: '신규', color: 'var(--brand-500)' },
              { name: '변동', color: 'var(--brand-200)' },
              { name: '연기', color: 'var(--gate-border)' },
            ]"
          />
        </section>
      </div>

      <div class="grid g2 sec">
        <section class="card">
          <h3>급변 — 마감 변동</h3>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>정책</th>
                  <th>유형</th>
                  <th>변경</th>
                  <th>시각</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in d.changes" :key="c.history_id">
                  <td>{{ c.title }}</td>
                  <td>
                    <span class="chip info">{{ c.change_type }}</span><span v-if="c.budget_exhaust_rate" class="cap">
                      {{ c.budget_exhaust_rate }}%</span
                    >
                  </td>
                  <td class="num">
                    <s class="cap">{{ c.prev_deadline_date }}</s> → {{ c.deadline_date }}
                  </td>
                  <td class="cap num">{{ c.changed_at.slice(5, 16) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section class="card">
          <h3>최근 공고</h3>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>정책</th>
                  <th>출처</th>
                  <th>룰셋</th>
                  <th>신뢰도</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in d.recent" :key="p.policy_id">
                  <td>
                    {{ p.title }}
                    <div class="cap">{{ p.region }} · {{ p.created_at.slice(0, 10) }}</div>
                  </td>
                  <td class="cap">{{ p.source }}</td>
                  <td>
                    <VerifyBadge v-if="p.verification_status" :status="p.verification_status" ops /><span v-else class="chip gate"
                      >원문 실패</span
                    >
                  </td>
                  <td class="num">{{ p.confidence_score != null ? Number(p.confidence_score).toFixed(2) : '-' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div class="grid g2 sec">
        <section class="card">
          <h3>수집 실행 이력</h3>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>시작</th>
                  <th>출처</th>
                  <th>결과</th>
                  <th>신규/변동</th>
                  <th>로그</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in d.runs" :key="r.run_id">
                  <td class="num cap">{{ r.started_at.slice(5, 16) }}</td>
                  <td>{{ r.source }}</td>
                  <td>
                    <span class="chip" :class="RUN[r.run_status]">{{ r.run_status }}</span>
                  </td>
                  <td class="num">{{ r.new_cnt }} / {{ r.changed_cnt }}</td>
                  <td class="cap">{{ r.log_text }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section class="card">
          <h3>게이트 이력 (G0·G1)</h3>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>게이트</th>
                  <th>사유</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="g in d.gateHistory" :key="g.gate_event_id">
                  <td>
                    <span class="chip mono" :class="g.released_at ? '' : 'gate'">{{ g.gate_code }}</span>
                  </td>
                  <td class="cap">{{ g.reason }}</td>
                  <td class="cap">
                    {{
                      g.released_at ? `해제 ${g.released_at.slice(5, 16)} · ${g.release_actor}` : `차단 중 (${g.raised_at.slice(5, 16)}~)`
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <p class="cap sec">
        수집 주기는 서버 설정값(COLLECT_CRON)으로만 바꿀 수 있고, 이 화면에서 수동 실행·주기 편집·G1 해제는 할 수 없어요 (FR-013).
      </p>
    </template>
  </div>
</template>

<style scoped>
.sec {
  margin-top: var(--s-5);
}
.pipe {
  display: flex;
  align-items: stretch;
  gap: 10px;
  flex-wrap: wrap;
}
.ps {
  flex: 1;
  min-width: 120px;
  background: var(--surface-2);
  border-radius: var(--r-md);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
}
.ps b {
  font-size: 28px;
  font-weight: 800;
}
.ps.vs {
  gap: 6px;
  justify-content: center;
  background: transparent;
  border: 1px solid var(--line);
}
.ps.vs b {
  font-size: 16px;
  margin-left: auto;
}
.pa {
  align-self: center;
  color: var(--n-400);
  font-weight: 800;
}
.pa.gate {
  color: var(--gate-strong);
  font-size: 13px;
  font-family: var(--font-mono);
}
.src {
  list-style: none;
  padding: 0;
  margin: 0;
}
.src li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.src li:last-child {
  border: 0;
}
</style>
