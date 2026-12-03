<script setup lang="ts">
/** S7 제휴 성과 (UC9, G5): 비식별 세그먼트 집계, 임계 미달은 수치 없이 사유만, 캠페인·성과 리포트. 개인 단위 데이터 없음 */
import { computed, onMounted, reactive, ref } from 'vue';
import { get, post } from '@/api/client';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/toast';
import GateBlock from '@/components/GateBlock.vue';

const auth = useAuth();
const isPartner = computed(() => auth.can('partner:request'));
const reqs = ref<any[]>([]);
const rep = ref<any>(null);
const sel = ref<any>(null);
const t = reactive({ region: '', ageBand: '', employmentType: '' });
const campaignTitle = ref('');
const busy = ref(false);
const exported = ref<any[] | null>(null);
const reqType = computed(() => (auth.user?.partnerName?.includes('은행') ? '중개' : '타겟홍보'));

async function load() {
  [reqs.value, rep.value] = await Promise.all([get('/partnership-requests'), get('/reports')]);
  if (!sel.value && reqs.value[0]) openReq(reqs.value[0]);
}
async function openReq(r: any) {
  sel.value = { ...(await get(`/partnership-requests/${r.request_id}/aggregates`)), meta: r };
  exported.value = null;
}
async function create() {
  busy.value = true;
  try {
    const r = await post('/partnership-requests', {
      requestType: reqType.value,
      target: { region: t.region || null, ageBand: t.ageBand || null, employmentType: t.employmentType || null },
    });
    toast('수요 집계를 만들었어요');
    await load();
    await openReq({ request_id: r.requestId });
  } catch (e: any) {
    alert(e.message);
  } finally {
    busy.value = false;
  }
}
async function launch() {
  try {
    const r = await post('/campaigns', { requestId: sel.value.request.request_id, title: campaignTitle.value });
    toast(`${r.channel} 캠페인을 ${r.recipients}명에게 보냈어요`);
    campaignTitle.value = '';
    load();
  } catch (e: any) {
    alert(e.message);
  }
}
async function exportRows() {
  exported.value = (await post('/aggregates/export', { requestId: sel.value.request.request_id })).rows;
  toast('비식별 집계를 반출했어요 (감사 기록됨)');
}
const blocked = computed(() => (sel.value?.aggregates ?? []).filter((a: any) => a.blocked));
const target = (s: string) => {
  const x = JSON.parse(s || '{}');
  return [x.region, x.ageBand, x.employmentType].filter(Boolean).join(' · ') || '전체';
};
const pct = (v: number) => `${(Number(v) * 100).toFixed(1)}%`;
onMounted(load);
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="t1">제휴 성과 <span class="chip mono">S7</span></h1>
        <p>{{ isPartner ? `${auth.user?.partnerName} · ` : '운영자 전체 열람 · ' }}개인을 알아볼 수 없는 세그먼트 집계만 제공해요.</p>
      </div>
      <div v-if="rep" class="row">
        <span class="counter"
          >캠페인 <b>{{ rep.campaigns.length }}</b></span
        >
        <span class="counter"
          >반응률 <b>{{ pct(rep.totals.responseRate) }}</b></span
        >
        <span class="counter"
          >참여율 <b>{{ pct(rep.totals.participationRate) }}</b></span
        >
      </div>
    </div>

    <div class="grid g3">
      <section v-if="isPartner" class="card">
        <h3>새 {{ reqType === '중개' ? '추천·중개' : '타겟 홍보' }} 요청</h3>
        <label class="field"
          ><span class="label">지역</span
          ><select v-model="t.region" class="select">
            <option value="">전체</option>
            <option v-for="r in ['충남', '대전', '세종', '서울', '경기', '충북']" :key="r">{{ r }}</option>
          </select></label
        >
        <label class="field"
          ><span class="label">연령대</span
          ><select v-model="t.ageBand" class="select">
            <option value="">전체</option>
            <option v-for="a in ['19-24', '25-29', '30-34']" :key="a">{{ a }}</option>
          </select></label
        >
        <label class="field"
          ><span class="label">고용형태</span
          ><select v-model="t.employmentType" class="select">
            <option value="">전체</option>
            <option v-for="e in ['재직', '구직', '학생', '기타']" :key="e">{{ e }}</option>
          </select></label
        >
        <button class="btn btn-primary btn-block" :disabled="busy" @click="create">수요 집계 요청</button>
        <p class="cap">
          {{ reqType === '중개' ? '금융사는 추천·중개만 할 수 있어요 (직접 판매 불가)' : '지자체는 B2G 푸시·배너만 할 수 있어요' }}
        </p>
      </section>
      <section class="card" :class="isPartner ? 'span2' : 'span3'">
        <h3>요청 목록</h3>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>#</th>
                <th v-if="!isPartner">제휴사</th>
                <th>유형</th>
                <th>대상</th>
                <th>캠페인</th>
                <th>G5</th>
                <th>접수</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="r in reqs"
                :key="r.request_id"
                class="click"
                :class="{ on: sel?.request.request_id === r.request_id }"
                @click="openReq(r)"
              >
                <td class="num">{{ r.request_id }}</td>
                <td v-if="!isPartner">{{ r.partner_name }}</td>
                <td>
                  <span class="chip">{{ r.request_type }}</span>
                </td>
                <td>{{ target(r.target_condition) }}</td>
                <td class="num">{{ r.campaign_cnt }}</td>
                <td>
                  <span v-if="r.blocked_cnt" class="chip gate">{{ r.blocked_cnt }}</span>
                </td>
                <td class="cap num">{{ r.received_at.slice(0, 16) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <section v-if="sel" class="card" style="margin-top: 16px">
      <div class="card-head">
        <h3>요청 #{{ sel.request.request_id }} 세그먼트 집계 · {{ target(sel.request.target_condition) }}</h3>
        <button v-if="isPartner" class="btn btn-outline btn-sm" @click="exportRows">비식별 집계 반출</button>
      </div>
      <GateBlock
        v-if="blocked.length"
        code="G5"
        :title="`표본 부족 세그먼트 ${blocked.length}개 — 집계 제공 거부`"
        :reason="blocked[0].reason + ' (BR-BIZ-01)'"
        releaser="자동 (표본 누적 후 재평가)"
        no-focus
        style="margin-bottom: 12px"
      >
        <span class="btn btn-locked btn-sm" aria-disabled="true">🔒 세그먼트 집계</span>
      </GateBlock>
      <p v-if="!sel.aggregates.length" class="empty">조건에 맞는 활동 기록이 없어요</p>
      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>지역</th>
              <th>연령대</th>
              <th>고용형태</th>
              <th>관심도</th>
              <th>표본</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in sel.aggregates" :key="a.aggId" :class="{ blk: a.blocked }">
              <td>{{ a.region }}</td>
              <td>{{ a.ageBand }}</td>
              <td>{{ a.employmentType }}</td>
              <template v-if="a.blocked"
                ><td colspan="2" class="cap" style="color: var(--gate-strong)">— {{ a.reason }}</td></template
              >
              <template v-else
                ><td>
                  <span class="chip" :class="{ 높음: 'ok', 중간: 'warn', 낮음: '' }[a.interest as string]">{{ a.interest }}</span>
                </td>
                <td class="num">{{ a.sampleCount }}</td></template
              >
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="exported" class="ok-box" style="margin-top: 10px">
        반출 {{ exported.length }}행 (임계 통과 세그먼트만) · 반출 감사 로그에 기록됐어요.
      </p>
      <div v-if="isPartner" class="row" style="margin-top: 14px">
        <input v-model="campaignTitle" class="input" style="flex: 1; min-width: 220px" aria-label="캠페인 제목" />
        <button class="btn btn-secondary" :disabled="campaignTitle.length < 2" @click="launch">
          {{ reqType === '중개' ? 'B2B 추천·중개' : 'B2G 푸시' }} 캠페인 실행
        </button>
      </div>
      <p v-if="isPartner" class="cap">수신 동의한 청년에게만 보내고, 개인 정보는 제휴사에 전달하지 않아요.</p>
    </section>

    <section v-if="rep" class="card" style="margin-top: 16px">
      <h3>성과 리포트</h3>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>캠페인</th>
              <th v-if="!isPartner">제휴사</th>
              <th>채널</th>
              <th>노출</th>
              <th>반응</th>
              <th>참여</th>
              <th>반응률</th>
              <th>참여율</th>
              <th>실행</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in rep.campaigns" :key="c.campaign_id">
              <td>{{ c.title }}</td>
              <td v-if="!isPartner">{{ c.partner_name }}</td>
              <td>
                <span class="chip info">{{ c.channel }}</span>
              </td>
              <td class="num">{{ c.impression_cnt }}</td>
              <td class="num">{{ c.response_cnt }}</td>
              <td class="num">{{ c.participation_cnt }}</td>
              <td class="num">
                <div class="bar" style="width: 80px; display: inline-block; vertical-align: middle">
                  <i :style="{ width: c.response_rate * 100 + '%' }" />
                </div>
                {{ pct(c.response_rate) }}
              </td>
              <td class="num">{{ pct(c.participation_rate) }}</td>
              <td class="cap num">{{ c.executed_at?.slice(0, 16) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
<style scoped>
.span2 {
  grid-column: span 2;
}
.span3 {
  grid-column: 1/-1;
}
.click {
  cursor: pointer;
}
.click:hover td {
  background: var(--surface-2);
}
.click.on td {
  background: var(--accent-soft);
}
.blk td {
  background: var(--gate-bg);
}
@media (max-width: 960px) {
  .span2 {
    grid-column: auto;
  }
}
</style>
