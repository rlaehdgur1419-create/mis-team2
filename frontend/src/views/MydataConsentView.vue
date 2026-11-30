<script setup lang="ts">
/** S2 마이데이터 동의 (UC4, G3): 항목별 체크(기본 해제), 벽+폴백 병치, 마스킹 표기, 항목별·전체 철회, 홍보 수신 동의 */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get, post, del } from '@/api/client';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/toast';
import GateBlock from '@/components/GateBlock.vue';
import ProgressRail from '@/components/ProgressRail.vue';
import LockedAction from '@/components/LockedAction.vue';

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
const agreedNow = computed(() => (data.value?.consent?.scopes ?? []).filter((s: any) => s.agreed).map((s: any) => s.item));

async function load() {
  data.value = await get('/mydata');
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

    <section v-if="data?.consent" class="card" style="margin-bottom: 16px">
      <div class="card-head">
        <h3>연동된 정보</h3>
        <span class="cap">유효기간 {{ data.consent.validUntil }}까지</span>
      </div>
      <table class="table">
        <tbody>
          <tr v-for="s in data.consent.scopes" :key="s.item">
            <td>
              <b>{{ s.item }}</b>
            </td>
            <td>
              <span v-if="data.values.find((v: any) => v.item === s.item)" class="mask num">{{
                data.values.find((v: any) => v.item === s.item).masked
              }}</span><span v-else class="cap">{{ s.revokedAt ? '철회·파기됨' : '동의 안 함' }}</span>
            </td>
            <td style="text-align: right">
              <button v-if="s.agreed" class="btn btn-ghost btn-sm" @click="revokeItem(s.item)">철회</button>
            </td>
          </tr>
        </tbody>
      </table>
      <div class="row" style="margin-top: 10px">
        <span class="cap">민감값은 범위로만 보여 드리고, 눌러도 정확값은 표시하지 않아요.</span><span class="spacer" /><button
          class="btn btn-outline btn-sm"
          @click="revokeItem()"
        >
          전체 철회
        </button>
      </div>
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
      <button class="btn btn-ghost btn-sm" type="button" @click="picked = ITEMS.map((i) => i.k)">전체 선택</button>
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
  color: #fff;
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
.hist {
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
  display: grid;
  gap: 6px;
  font-size: 14px;
}
@media (max-width: 640px) {
  .y-split {
    grid-template-columns: 1fr;
  }
}
</style>
