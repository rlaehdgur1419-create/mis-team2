<script setup lang="ts">
/** S3 혜택 스크리닝 결과 (UC5): 큰 숫자 헤드라인, 검증 배지, D-Day, 미확인 조건, 근거 드로어, 0건 안내. P2에는 차단 블록 없음 */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get, post } from '@/api/client';
import { toast } from '@/stores/toast';
import ProgressRail from '@/components/ProgressRail.vue';
import PolicyCard from '@/components/PolicyCard.vue';
import EvidenceDrawer from '@/components/EvidenceDrawer.vue';
import IncomeGuide from '@/components/IncomeGuide.vue';
import { parseBand } from '@/data/medianIncome';

const router = useRouter();
const r = ref<any>(null);
const needProfile = ref(false);
const busy = ref(false);
const filter = ref<'all' | '적합' | '조건미확인' | 'urgent'>('all');
const cat = ref('');
const ev = ref<any>(null);
const evOpen = ref(false);
const calFail = ref<string | null>(null);
/** R2-11 소득분위 안내 창 — 화면에 하나만 두고 카드가 연다 */
const guideOpen = ref(false);
const guideMax = ref<number | null>(null);
/** 내 구간(두 분위 묶음): 직접 입력 > 마이데이터 (마이데이터 화면과 같은 식, FR-017) */
const myBand = ref<[number, number] | null>(null);
function openGuide(m: any) {
  guideMax.value = parseBand(m.incomeRequired ?? m.incomeLimit?.required)?.[1] ?? null;
  guideOpen.value = true;
}
async function loadBand() {
  const d = await get<any>('/mydata').catch(() => null);
  myBand.value = parseBand(d?.selfIncome?.band ?? d?.values?.find((v: any) => v.item === '소득분위')?.masked);
}

const list = computed(() =>
  (r.value?.matched ?? []).filter(
    (m: any) =>
      (filter.value === 'all' || (filter.value === 'urgent' ? m.dday != null && m.dday <= 7 : m.fit === filter.value)) &&
      (!cat.value || m.category === cat.value),
  ),
);
const cats = computed(() => [...new Set((r.value?.matched ?? []).map((m: any) => m.category))]);

async function load() {
  try {
    r.value = await get('/matches');
    if (!r.value.total) await rescreen();
  } catch (e: any) {
    if (e.status === 422) needProfile.value = true;
  }
}
async function rescreen() {
  busy.value = true;
  try {
    r.value = await post('/matches/screen');
    needProfile.value = false;
  } catch (e: any) {
    if (e.code === 'PROFILE_REQUIRED') needProfile.value = true;
  } finally {
    busy.value = false;
  }
}
async function openEvidence(m: any) {
  evOpen.value = true;
  ev.value = null;
  ev.value = await get(`/matches/${m.matchId}/evidence`);
}
async function addCal(m: any, provider: 'Google' | null = 'Google') {
  try {
    const x = await post('/events', { matchId: m.matchId, provider });
    m.eventId = x.eventIds[0];
    if (x.regStatus === '인앱대체')
      calFail.value = `${m.title}: Google 캘린더 등록에 실패해 인앱 캘린더에 등록했어요. (${x.fallbackReason})`;
    else toast('캘린더에 등록했어요');
  } catch (e: any) {
    alert(e.message);
  }
}
onMounted(() => {
  load();
  loadBand();
});
</script>

<template>
  <div class="page">
    <ProgressRail :current="3" :done="[1, 2]" />
    <div v-if="needProfile" class="card empty">
      <p class="t3">프로필을 먼저 채워 주세요</p>
      <p>연령·거주지·가구원 수·고용형태가 있어야 혜택을 찾을 수 있어요.</p>
      <RouterLink to="/profile" class="btn btn-primary">프로필 입력하기</RouterLink>
    </div>
    <template v-else-if="r">
      <div class="page-head">
        <div>
          <p class="cap">마지막 확인 {{ r.screenedAt ?? '-' }}</p>
          <h1 class="display">
            받을 수 있는 혜택 <span class="num" style="color: var(--accent)">{{ r.summary.fit }}건</span>을 찾았어요
          </h1>
          <p>조건 확인이 더 필요한 정책 {{ r.summary.unknown }}건 · 7일 안에 마감 {{ r.summary.urgent }}건</p>
          <p v-if="r.summary.incomeFit" class="cap">
            내 소득분위로 신청할 수 있는 소득 기준 정책 {{ r.summary.incomeFit }}건을 맨 앞에 보여 드려요.
          </p>
        </div>
        <button class="btn btn-outline" :disabled="busy" @click="rescreen">{{ busy ? '확인 중…' : '다시 확인하기' }}</button>
      </div>
      <p v-if="calFail" class="fallback" style="margin-bottom: 12px">
        ↪ 외부 캘린더 대신 인앱 캘린더에 등록했어요 — {{ calFail }} <RouterLink to="/calendar">캘린더에서 재연동</RouterLink>
      </p>
      <p v-if="r.summary.unknown" class="info-box" style="margin-bottom: 16px">
        소득·주거 조건을 확인하지 못한 정책이 있어요. <RouterLink to="/mydata">마이데이터를 연동</RouterLink>하면 더 정확해져요.
      </p>
      <div class="row" style="margin-bottom: 16px">
        <div class="seg" role="group" aria-label="결과 필터">
          <button :aria-pressed="filter === 'all'" @click="filter = 'all'">전체 {{ r.matched.length }}</button>
          <button :aria-pressed="filter === '적합'" @click="filter = '적합'">적합 {{ r.summary.fit }}</button>
          <button :aria-pressed="filter === '조건미확인'" @click="filter = '조건미확인'">조건 미확인 {{ r.summary.unknown }}</button>
          <button :aria-pressed="filter === 'urgent'" @click="filter = 'urgent'">마감 임박 {{ r.summary.urgent }}</button>
        </div>
        <select v-model="cat" class="select" style="width: auto; height: 40px" aria-label="분야">
          <option value="">모든 분야</option>
          <option v-for="c in cats" :key="String(c)">{{ c }}</option>
        </select>
      </div>
      <TransitionGroup name="fade" tag="div" class="grid g3">
        <PolicyCard
          v-for="m in list"
          :key="m.matchId"
          :m="m"
          @evidence="openEvidence(m)"
          @explain="router.push(`/explain/${m.policyId}`)"
          @calendar="addCal(m)"
          @income-guide="openGuide(m)"
        />
      </TransitionGroup>
      <section v-if="r.incomeLimited?.length && filter === 'all'" class="limited">
        <div class="lim-head">
          <h2 class="t3">
            소득 조건 때문에 신청이 어려운 정책 <span class="num">{{ r.incomeLimited.length }}건</span>
          </h2>
          <p class="cap">
            다른 조건은 맞지만 내 소득분위가 기준을 넘어요. 정책 정보는 볼 수 있고, 신청하러 가기를 누르면 제약 안내가 먼저 떠요.
            <RouterLink to="/mydata">소득 정보 확인하기</RouterLink>
          </p>
        </div>
        <div class="grid g3">
          <PolicyCard
            v-for="m in r.incomeLimited.filter((x: any) => !cat || x.category === cat)"
            :key="m.matchId"
            :m="m"
            @evidence="openEvidence(m)"
            @explain="router.push(`/explain/${m.policyId}`)"
            @calendar="addCal(m)"
            @income-guide="openGuide(m)"
          />
        </div>
      </section>
      <div v-if="!r.matched.length" class="card">
        <p class="t3">지금 조건으로 받을 수 있는 혜택이 없어요</p>
        <p class="muted">조건이 비슷한 정책과 맞지 않는 이유를 보여 드릴게요.</p>
        <ul class="sim">
          <li v-for="s in r.similar" :key="s.matchId">
            <b>{{ s.title }}</b> <span class="cap">— {{ s.failed.join(', ') }}</span>
          </li>
        </ul>
      </div>
      <p v-else-if="!list.length" class="empty">이 조건에 맞는 결과가 없어요</p>
      <div class="row" style="margin-top: 24px">
        <span class="spacer" /><RouterLink to="/calendar" class="btn btn-primary btn-lg">마감 캘린더로</RouterLink>
      </div>
    </template>
    <div v-else class="empty">혜택을 찾는 중이에요…</div>
    <EvidenceDrawer v-if="evOpen" :data="ev" :my-band="myBand" @close="evOpen = false" />
    <IncomeGuide :open="guideOpen" :my-band="myBand" :max-decile="guideMax" @close="guideOpen = false" />
  </div>
</template>
<style scoped>
.limited {
  margin-top: 32px;
  padding-top: 20px;
  border-top: 1px solid var(--line-strong);
}
.lim-head {
  margin-bottom: 12px;
}
.lim-head h2 {
  margin: 0 0 4px;
}
.sim {
  margin: 8px 0 0;
  padding-left: 18px;
  display: grid;
  gap: 6px;
}
</style>
