<script setup lang="ts">
/** S2 마이데이터 동의 (UC4, G3): 항목별 체크(기본 해제), 벽+폴백 병치, 마스킹 표기, 항목별·전체 철회, 홍보 수신 동의 */
import { computed, nextTick, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get, post, put, del } from '@/api/client';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/toast';
import GateBlock from '@/components/GateBlock.vue';
import ProgressRail from '@/components/ProgressRail.vue';
import LockedAction from '@/components/LockedAction.vue';
import IncomeGuide from '@/components/IncomeGuide.vue';
import { MEDIAN_YEAR, bandOf, clampHousehold, decileOfAnnual, parseBand } from '@/data/medianIncome';

const auth = useAuth();
const router = useRouter();
const ITEMS = [
  { k: '소득분위', d: '소득 기준 정책을 정확히 판별해요' },
  { k: '건보료', d: '중위소득 산정에 쓰여요' },
  { k: '주거형태', d: '월세·전세 지원 정책을 판별해요' },
];
const picked = ref<string[]>([]);
const data = ref<any>(null);
const gate = ref<any>(null);
const busy = ref(false);
const fallbackMsg = ref('');
const guideOpen = ref(false);
/** 내 소득분위 구간(마스킹, 예: '3–4분위'). 직접 입력한 연소득이 있으면 그 값을 먼저 쓴다 */
const myBand = computed(() =>
  parseBand(data.value?.selfIncome?.band ?? data.value?.values?.find((v: any) => v.item === '소득분위')?.masked),
);

/* R2-12 연소득 직접 입력 → 기준 중위소득으로 소득분위 재산정 */
const household = ref<number | null>(null);
const incomeMan = ref<number | ''>('');
const editingIncome = ref(false);
const savingIncome = ref(false);
const incomeErr = ref('');
const hh = computed(() => data.value?.selfIncome?.householdSize ?? clampHousehold(household.value));
const previewBand = computed(() =>
  incomeMan.value === '' || Number(incomeMan.value) < 0 ? null : bandOf(decileOfAnnual(Number(incomeMan.value) * 10_000, hh.value)),
);
async function saveIncome() {
  incomeErr.value = '';
  if (incomeMan.value === '' || Number(incomeMan.value) < 0) {
    incomeErr.value = '연소득을 만 원 단위 숫자로 입력해 주세요';
    return;
  }
  savingIncome.value = true;
  try {
    data.value = await put('/mydata/self-income', { annualIncome: Math.round(Number(incomeMan.value) * 10_000) });
    incomeMan.value = '';
    editingIncome.value = false;
    toast(`소득분위를 다시 계산했어요 (${data.value.selfIncome.band})`);
  } catch (e: any) {
    // FR-212a 거부 이유: 서버 검증의 항목별 문구(예: '연소득이 너무 커요')를 먼저 보여 준다
    incomeErr.value = e.data?.fields?.[0]?.message ?? e.message;
  } finally {
    savingIncome.value = false;
  }
}
/* R2-13 직접 입력으로 계산한 소득분위를 '연동된 정보'에 반영 */
const linking = ref(false);
const flashItem = ref('');
const linkedCard = ref<HTMLElement | null>(null);
async function linkIncome() {
  linking.value = true;
  try {
    data.value = await post('/mydata/self-income/link');
    toast(`연동된 정보의 소득분위를 ${data.value.selfIncome.band}로 업데이트했어요`);
    flashItem.value = '소득분위';
    await nextTick();
    linkedCard.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => (flashItem.value = ''), 2400);
  } catch (e: any) {
    toast(e.message);
  } finally {
    linking.value = false;
  }
}
const valueOf = (item: string) => data.value?.values?.find((v: any) => v.item === item);
async function deleteIncome() {
  if (
    !confirm(
      data.value?.selfIncome?.linkedBefore
        ? '직접 입력한 연소득을 지울까요? 이 값으로 연동한 소득분위도 함께 바로 파기돼요.'
        : '직접 입력한 연소득을 지울까요? 저장된 값은 바로 파기돼요.',
    )
  )
    return;
  data.value = await del('/mydata/self-income');
  toast('직접 입력한 연소득을 지웠어요');
}
const agreedNow = computed(() => (data.value?.consent?.scopes ?? []).filter((s: any) => s.agreed).map((s: any) => s.item));

async function load() {
  data.value = await get('/mydata');
  if (household.value == null) household.value = (await get('/profiles/me').catch(() => null))?.profile?.householdSize ?? null;
}
onMounted(load);
function toggle(k: string) {
  picked.value = picked.value.includes(k) ? picked.value.filter((x) => x !== k) : [...picked.value, k];
  gate.value = null;
}
async function connect() {
  if (!picked.value.length) {
    try {
      await post('/consents', { items: [] });
    } catch (e: any) {
      gate.value = e.data?.gate;
    }
    return;
  }
  busy.value = true;
  try {
    const r = await post('/consents', { items: picked.value });
    fallbackMsg.value = r.fallback ? '마이데이터 사업자 연결에 실패해 프로필만으로 계속 진행해요.' : '';
    toast('마이데이터를 연동했어요');
    picked.value = [];
    await load();
  } catch (e: any) {
    gate.value = e.data?.gate ?? null;
  } finally {
    busy.value = false;
  }
}
async function fallback() {
  await post('/consents/fallback');
  router.push('/screening');
}
async function revokeItem(item?: string) {
  if (
    !confirm(
      item
        ? `${item} 동의를 철회할까요? 저장된 값은 바로 파기돼요.`
        : '전체 동의를 철회할까요? 연동한 값과 판정 기록의 민감 항목이 바로 파기돼요.',
    )
  )
    return;
  data.value = await del(`/consents/${data.value.consent.consentId}`, item ? { items: item } : undefined);
  toast('철회하고 파기했어요');
}
</script>

<template>
  <div class="page narrow">
    <ProgressRail :current="2" :done="[1]" :blocked="gate ? { step: 2, code: 'G3' } : null" />
    <div class="page-head">
      <div>
        <h1 class="t1">마이데이터 연동 <span class="chip">선택</span></h1>
        <p>동의한 항목만 가져와요. 연동하지 않아도 프로필만으로 혜택을 찾을 수 있어요.</p>
      </div>
    </div>

    <section v-if="data?.consent" ref="linkedCard" class="card" style="margin-bottom: 16px">
      <div class="card-head">
        <h3>연동된 정보</h3>
        <span class="cap">유효기간 {{ data.consent.validUntil }}까지</span>
      </div>
      <table class="table">
        <tbody>
          <tr v-for="s in data.consent.scopes" :key="s.item" :class="{ flash: flashItem === s.item }">
            <td>
              <b>{{ s.item }}</b>
            </td>
            <td>
              <span v-if="valueOf(s.item)" class="mask num">{{ valueOf(s.item).masked }}</span><span v-else class="cap">{{
                s.revokedAt ? '철회·파기됨' : s.agreed ? '값 없음' : '동의 안 함'
              }}</span>
              <span v-if="valueOf(s.item)?.source === '직접입력'" class="chip brand src">직접 입력</span>
              <button v-if="s.item === '소득분위'" type="button" class="btn btn-ghost btn-sm" @click="guideOpen = true">ⓘ 구간 안내</button>
            </td>
            <td style="text-align: right">
              <button v-if="s.agreed" class="btn btn-ghost btn-sm" @click="revokeItem(s.item)">철회</button>
            </td>
          </tr>
        </tbody>
      </table>
      <div class="row" style="margin-top: 10px">
        <span class="cap">민감값은 범위로만 보여 드리고, 눌러도 정확값은 표시하지 않아요. 지금 값은 시연용 모의 데이터예요.</span
        ><span class="spacer" /><button class="btn btn-outline btn-sm" @click="revokeItem()">전체 철회</button>
      </div>
    </section>

    <section class="card self-income" style="margin-bottom: 16px">
      <div class="card-head">
        <h3>연소득 직접 입력 <span class="chip">선택</span></h3>
        <button type="button" class="btn btn-ghost btn-sm" @click="guideOpen = true">ⓘ 소득분위 안내</button>
      </div>
      <p class="cap" style="margin: 0 0 12px">
        마이데이터는 사업자 인증이 필요한 민감정보라 지금은 시연용 모의 데이터예요. 가구 연소득을 직접 입력하면
        {{ MEDIAN_YEAR }}년 기준 중위소득으로 소득분위를 다시 계산해 혜택 판정에 써요. 직접 입력한 값이 마이데이터 소득분위보다 먼저 쓰이고,
        '마이데이터에 연동'을 누르면 위 연동된 정보에도 반영돼요.
      </p>

      <div v-if="data?.selfIncome && !editingIncome" class="saved">
        <div>
          <span class="cap">입력한 연소득</span>
          <b class="mask num">{{ data.selfIncome.masked }}</b>
        </div>
        <div>
          <span class="cap">다시 계산한 소득분위</span>
          <b class="num">{{ data.selfIncome.band }}</b>
          <span class="cap">{{ data.selfIncome.householdSize }}인 가구 기준</span>
        </div>
        <div class="row" style="gap: 6px">
          <span v-if="data.selfIncome.linked" class="chip ok">✓ 마이데이터 연동됨</span>
          <button
            v-else
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="linking"
            data-testid="self-income-link"
            @click="linkIncome"
          >
            {{ linking ? '연동 중…' : data.selfIncome.linkedBefore ? '바뀐 값 다시 연동' : '마이데이터에 연동' }}
          </button>
          <button type="button" class="btn btn-outline btn-sm" @click="editingIncome = true">다시 입력</button>
          <button type="button" class="btn btn-ghost btn-sm" @click="deleteIncome">삭제</button>
        </div>
      </div>
      <p v-if="data?.selfIncome && !data.selfIncome.householdFromProfile" class="cap warn-line">
        프로필에 가구원 수가 없어 1인 가구로 계산했어요. <RouterLink to="/profile">프로필에서 가구원 수 입력</RouterLink>
      </p>

      <form v-if="!data?.selfIncome || editingIncome" class="inc-form" @submit.prevent="saveIncome">
        <label class="field" style="margin: 0">
          <span class="label">가구 연소득 (세전)</span>
          <span class="inc-input">
            <input
              v-model="incomeMan"
              class="input num"
              type="number"
              inputmode="numeric"
              min="0"
              step="1"
              placeholder="예: 3200"
              aria-describedby="inc-help"
              data-testid="self-income"
            /><span class="unit">만 원</span>
          </span>
          <span id="inc-help" class="cap"
            >1인 가구면 본인 연소득을, 여러 명이면 가구원 소득을 모두 더해 입력해요. ({{ hh }}인 가구 기준)</span
          >
        </label>
        <p v-if="previewBand" class="cap preview">
          예상 소득분위 <b class="num">{{ previewBand }}</b>
        </p>
        <p v-if="incomeErr" class="cap warn-line" role="alert">{{ incomeErr }}</p>
        <div class="row" style="gap: 6px">
          <button class="btn btn-primary btn-sm" :disabled="savingIncome">{{ savingIncome ? '계산 중…' : '저장하고 다시 계산' }}</button>
          <button v-if="editingIncome" type="button" class="btn btn-ghost btn-sm" @click="editingIncome = false">취소</button>
        </div>
      </form>
    </section>

    <section class="card">
      <h3>{{ data?.consent ? '항목 다시 동의하기' : '어떤 정보를 가져올까요?' }}</h3>
      <div class="items">
        <button
          v-for="it in ITEMS"
          :key="it.k"
          type="button"
          class="item"
          role="checkbox"
          :aria-checked="picked.includes(it.k)"
          @click="toggle(it.k)"
        >
          <span class="box" aria-hidden="true">{{ picked.includes(it.k) ? '✓' : '' }}</span>
          <span
            ><b>{{ it.k }}</b> <span class="chip gate">민감</span><br /><span class="cap">{{ it.d }}</span></span
          >
          <span v-if="agreedNow.includes(it.k)" class="chip ok" style="margin-left: auto">연동 중</span>
        </button>
      </div>
      <div class="row">
        <button class="btn btn-ghost btn-sm" type="button" @click="picked = ITEMS.map((i) => i.k)">전체 선택</button>
        <span class="spacer" />
        <button class="btn btn-ghost btn-sm" type="button" @click="guideOpen = true">ⓘ 소득분위가 뭔가요?</button>
      </div>
    </section>

    <div class="y-split">
      <div>
        <GateBlock
          v-if="gate"
          code="G3"
          title="동의한 항목이 없어 연동할 수 없어요"
          :reason="gate.reason"
          releaser="본인 동의"
          style="margin-bottom: 10px"
          no-focus
        />
        <LockedAction
          :locked="!picked.length && !!gate"
          label="동의하고 연동"
          reason="동의 항목 없음 (BR-MYD-01)"
          block
          size="lg"
          :busy="busy"
          @click="connect"
        />
      </div>
      <div class="fallback fb">
        <b>↪ 프로필만으로 계속</b>
        <p class="cap" style="margin: 4px 0 10px">소득·주거 조건은 '조건 미확인'으로 표시돼요.</p>
        <button class="btn btn-outline btn-block" @click="fallback">프로필만으로 계속</button>
      </div>
    </div>
    <p v-if="fallbackMsg" class="fallback" style="margin-top: 12px">↪ {{ fallbackMsg }}</p>

    <section class="card" style="margin-top: 16px">
      <div class="row">
        <div>
          <b>제휴 기관 맞춤 안내 받기</b>
          <div class="cap">지자체 정책 안내·금융상품 추천(판매 아님)을 알림으로 받아요. 언제든 끌 수 있어요.</div>
        </div>
        <span class="spacer" />
        <div class="seg">
          <button :aria-pressed="auth.user?.promoConsent" @click="auth.setPromo(true)">받기</button
          ><button :aria-pressed="!auth.user?.promoConsent" @click="auth.setPromo(false)">안 받기</button>
        </div>
      </div>
    </section>

    <details v-if="data?.history?.length" class="card" style="margin-top: 16px">
      <summary><b>동의·열람 이력</b> <span class="cap">철회해도 이력은 보존돼요</span></summary>
      <ul class="hist">
        <li v-for="(h, i) in data.history" :key="i">
          <span class="chip">{{ h.access_type }}</span> {{ h.scope_item ?? '' }} <span class="cap">{{ h.occurred_at }}</span>
        </li>
      </ul>
    </details>
    <IncomeGuide :open="guideOpen" :my-band="myBand" @close="guideOpen = false" />
  </div>
</template>

<style scoped>
.items {
  display: grid;
  gap: 8px;
  margin-bottom: 8px;
}
.item {
  display: flex;
  gap: 12px;
  align-items: center;
  text-align: left;
  border: 1.5px solid var(--line-strong);
  background: var(--surface);
  border-radius: var(--r-md);
  padding: 14px;
  font: inherit;
  color: var(--fg);
  cursor: pointer;
  min-height: 44px;
}
.item[aria-checked='true'] {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.box {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 1.5px solid var(--line-strong);
  display: grid;
  place-items: center;
  font-weight: 800;
  color: var(--fg-inverse);
  flex: none;
}
.item[aria-checked='true'] .box {
  background: var(--accent);
  border-color: var(--accent);
}
.y-split {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 16px;
  align-items: start;
}
.fb {
  padding: 14px;
}
.mask {
  background: repeating-linear-gradient(135deg, var(--surface-2) 0 6px, var(--line) 6px 8px);
  padding: 2px 8px;
  border-radius: 6px;
  font-weight: 700;
}
.saved {
  display: grid;
  grid-template-columns: 1fr 1fr auto;
  gap: 12px;
  align-items: center;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface-2);
}
.saved > div:not(.row) {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
}
.saved .row {
  flex-wrap: wrap;
  justify-content: flex-end;
}
.src {
  margin-left: 6px;
}
tr.flash td {
  animation: flash 2.4s ease-out;
}
@keyframes flash {
  0%,
  40% {
    background: var(--accent-soft);
  }
  100% {
    background: transparent;
  }
}
@media (prefers-reduced-motion: reduce) {
  tr.flash td {
    animation: none;
    background: var(--accent-soft);
  }
}
.inc-form {
  display: grid;
  gap: 10px;
}
.inc-input {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 260px;
}
.unit {
  white-space: nowrap;
  font-weight: 600;
}
.preview {
  margin: 0;
}
.warn-line {
  margin: 8px 0 0;
  color: var(--gate-fg);
}
.hist {
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
  display: grid;
  gap: 6px;
  font-size: 14px;
}
@media (max-width: 640px) {
  .y-split,
  .saved {
    grid-template-columns: 1fr;
  }
}
</style>
