<script setup lang="ts">
/**
 * 소득분위 안내 (R2-11): 기준 중위소득을 기준으로 1~10분위의 월 소득 기준과 설명을 보여 준다.
 * - myBand: 마이데이터로 연동된 내 구간(마스킹된 두 분위 묶음). 정확한 분위는 보여 주지 않는다 (FR-017)
 * - maxDecile: 정책 조건 'N분위 이하'의 N. 해당하는 줄을 표시한다
 */
import { computed, nextTick, ref, watch } from 'vue';
import { get } from '@/api/client';
import { useAuth } from '@/stores/auth';
import {
  COMMON_PCTS,
  DECILES,
  MEDIAN_INCOME,
  MEDIAN_YEAR,
  NEXT_YEAR,
  SOURCE,
  amountOf,
  clampHousehold,
  decileOfPct,
  won,
} from '@/data/medianIncome';

const props = defineProps<{ open: boolean; myBand?: [number, number] | null; maxDecile?: number | null }>();
const emit = defineEmits<{ close: [] }>();
const auth = useAuth();
const household = ref(1);
const fromProfile = ref(false);
const closeBtn = ref<HTMLButtonElement | null>(null);

watch(
  () => props.open,
  async (o) => {
    if (!o) return;
    await nextTick();
    closeBtn.value?.focus();
    if (fromProfile.value || !auth.can('profile:manage')) return;
    try {
      const r = await get('/profiles/me');
      if (r.profile?.householdSize) {
        household.value = clampHousehold(r.profile.householdSize);
        fromProfile.value = true;
      }
    } catch {
      /* 프로필이 없으면 1인 가구로 보여 준다 */
    }
  },
  { immediate: true },
);

const rows = computed(() =>
  DECILES.map((d, i) => {
    const lo = i === 0 ? 0 : amountOf(DECILES[i - 1].pct, household.value);
    const hi = amountOf(d.pct, household.value);
    return {
      ...d,
      range: d.n === 10 ? `${won(hi)} 초과` : d.n === 1 ? `${won(hi)} 이하` : `${won(lo + 1)} ~ ${won(hi)}`,
      mine: !!props.myBand && d.n >= props.myBand[0] && d.n <= props.myBand[1],
      ok: props.maxDecile != null && d.n <= props.maxDecile,
    };
  }),
);
const common = computed(() => COMMON_PCTS.map((p) => ({ p, amt: won(amountOf(p, household.value)), n: decileOfPct(p) })));
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="scrim" @click.self="emit('close')" @keydown.esc="emit('close')">
      <div class="dlg" role="dialog" aria-modal="true" aria-labelledby="ig-title">
        <div class="card-head">
          <h2 id="ig-title" class="t2">소득분위 안내</h2>
          <button ref="closeBtn" class="btn btn-ghost btn-sm" aria-label="닫기" @click="emit('close')">✕</button>
        </div>
        <p class="cap lead">
          소득분위는 가구의 월 소득이 <b>{{ MEDIAN_YEAR }}년 기준 중위소득</b>의 몇 %인지에 따라 1~10분위로 나눈 구간이에요. 숫자가 작을수록
          소득이 적어요.
        </p>

        <div class="row hh">
          <span class="label">가구원 수</span>
          <div class="seg" role="group" aria-label="가구원 수">
            <button
              v-for="h in Object.keys(MEDIAN_INCOME).map(Number)"
              :key="h"
              type="button"
              :aria-pressed="household === h"
              @click="household = h"
            >
              {{ h }}인{{ h === 6 ? '+' : '' }}
            </button>
          </div>
          <span v-if="fromProfile" class="cap">프로필 기준</span>
        </div>
        <p class="median">
          {{ household }}인 가구 기준 중위소득 <b class="num">월 {{ won(MEDIAN_INCOME[household]) }}</b>
        </p>

        <div class="commons">
          <div v-for="c in common" :key="c.p" class="common">
            <span class="cap">중위소득 {{ c.p }}%</span>
            <b class="num">월 {{ c.amt }}</b>
            <span class="chip">{{ c.n }}분위 이내</span>
          </div>
        </div>

        <div class="table-wrap">
          <table class="table ig">
            <thead>
              <tr>
                <th scope="col">분위</th>
                <th scope="col">중위소득 대비</th>
                <th scope="col">월 소득 기준</th>
                <th scope="col" class="d-col">설명</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows" :key="r.n" :class="{ mine: r.mine, ok: r.ok }">
                <th scope="row" class="num">
                  {{ r.n }}분위
                  <span v-if="r.mine" class="chip brand">내 구간</span>
                </th>
                <td class="num">{{ r.n === 10 ? `${r.pct}% 초과` : `${r.pct}% 이하` }}</td>
                <td class="num">{{ r.range }}</td>
                <td class="d-col cap">{{ r.desc }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="maxDecile" class="cap legend"><span class="sw ok" /> 이 정책의 소득 조건({{ maxDecile }}분위 이하)에 해당하는 구간</p>
        <p v-if="myBand" class="cap legend">
          <span class="sw mine" /> 마이데이터로 연동된 내 구간 ({{ myBand[0] }}–{{ myBand[1] }}분위). 정확한 분위는 보여 드리지 않아요.
        </p>

        <ul class="cap foot">
          <li>월 소득은 세전 기준이고, 실제 심사는 소득과 재산을 함께 따진 '소득인정액'으로 해요.</li>
          <li>정책마다 기준(중위소득 비율, 건보료 등)이 다를 수 있어요. 정확한 조건은 공고 원문을 확인하세요.</li>
          <li>{{ NEXT_YEAR.year }}년 1월부터는 새 기준(1인 {{ won(NEXT_YEAR.one) }}, 4인 {{ won(NEXT_YEAR.four) }})이 적용돼요.</li>
          <li>출처: {{ SOURCE }}</li>
        </ul>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.scrim {
  position: fixed;
  inset: 0;
  background: rgba(25, 24, 19, 0.42);
  z-index: 100;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 56px 16px 16px;
  overflow-y: auto;
}
:root[data-theme='dark'] .scrim {
  background: rgba(0, 0, 0, 0.6); /* R2-10 어두운 바탕에서도 덮개가 보이게 */
}
.dlg {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: var(--e-3);
  width: 720px;
  max-width: 100%;
  padding: var(--s-6);
}
.lead {
  margin: 0 0 14px;
}
.hh {
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.median {
  margin: 0 0 12px;
}
.commons {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 14px;
}
.common {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface-2);
}
.common .chip {
  align-self: flex-start;
  margin-top: 4px;
}
.ig th[scope='row'] {
  white-space: nowrap;
  font-weight: 700;
}
.ig td.num {
  white-space: nowrap;
}
.ig tr.ok td,
.ig tr.ok th {
  background: var(--accent-soft);
}
.ig tr.mine th,
.ig tr.mine td {
  box-shadow: inset 0 0 0 9999px rgba(127, 127, 127, 0.08);
  font-weight: 700;
}
.ig tr.mine th:first-child {
  border-left: 4px solid var(--accent);
}
.legend {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0 0;
}
.sw {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  flex: none;
  border: 1px solid var(--line-strong);
}
.sw.ok {
  background: var(--accent-soft);
}
.sw.mine {
  border-left: 4px solid var(--accent);
}
.foot {
  margin: 14px 0 0;
  padding-left: 18px;
  display: grid;
  gap: 4px;
}
@media (max-width: 640px) {
  .commons {
    grid-template-columns: 1fr;
  }
  .d-col {
    display: none;
  }
  .dlg {
    padding: 16px;
  }
}
</style>
