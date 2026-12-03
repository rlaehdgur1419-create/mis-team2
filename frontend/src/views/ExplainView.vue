<script setup lang="ts">
/** S4 쉬운 해설 (UC6): 핵심 요약·준비 체크리스트·원문 탭. 실패 시 '요약 미제공' + 원문 링크 폴백 */
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { post } from '@/api/client';

const route = useRoute();
const e = ref<any>(null);
const err = ref('');
const tab = ref<'sum' | 'check' | 'orig'>('sum');
const checked = ref<number[]>([]);
onMounted(async () => {
  try {
    e.value = await post('/explanations/compose', { policyId: Number(route.params.policyId) });
  } catch (x: any) {
    err.value = x.message;
  }
  const saved = localStorage.getItem(`ypm.check.${route.params.policyId}`);
  if (saved) checked.value = JSON.parse(saved);
});
function toggle(i: number) {
  checked.value = checked.value.includes(i) ? checked.value.filter((x) => x !== i) : [...checked.value, i];
  localStorage.setItem(`ypm.check.${route.params.policyId}`, JSON.stringify(checked.value));
}
</script>
<template>
  <div class="page narrow">
    <button class="btn btn-ghost btn-sm" @click="$router.back()">← 돌아가기</button>
    <p v-if="err" class="fallback">↪ {{ err }}</p>
    <template v-if="e">
      <div class="page-head">
        <div>
          <p class="cap">{{ e.agency }} · 판본 {{ e.revision }}<template v-if="e.reused"> · 저장된 해설</template></p>
          <h1 class="t1">{{ e.title }}</h1>
          <p>
            <b>{{ e.benefit }}</b> · 마감 {{ e.deadline ?? '상시' }}
          </p>
        </div>
      </div>
      <div class="seg" role="tablist" style="margin-bottom: 16px">
        <button role="tab" :aria-pressed="tab === 'sum'" @click="tab = 'sum'">핵심 요약</button>
        <button role="tab" :aria-pressed="tab === 'check'" @click="tab = 'check'">준비 체크리스트</button>
        <button role="tab" :aria-pressed="tab === 'orig'" @click="tab = 'orig'">원문</button>
      </div>
      <div v-if="e.status === '실패' && tab !== 'orig'" class="fallback">
        <b>↪ 요약 미제공</b>
        <p style="margin: 6px 0 10px">이 공고는 쉬운 해설을 만들지 못했어요(원문 텍스트를 읽을 수 없음). 원문에서 직접 확인해 주세요.</p>
        <a class="btn btn-outline btn-sm" :href="e.original.uri" target="_blank" rel="noopener">원문 공고 열기</a>
      </div>
      <section v-else-if="tab === 'sum'" class="card sum">
        <p v-for="(l, i) in e.summary.split('\n')" :key="i">{{ l }}</p>
      </section>
      <section v-else-if="tab === 'check'" class="card">
        <p class="cap" style="margin-top: 0">{{ checked.length }} / {{ e.checklist.length }} 준비했어요</p>
        <div class="bar" style="margin-bottom: 12px">
          <i :style="{ width: (checked.length / Math.max(1, e.checklist.length)) * 100 + '%', background: 'var(--ok-fg)' }" />
        </div>
        <button v-for="(c, i) in e.checklist" :key="i" class="ck" role="checkbox" :aria-checked="checked.includes(i)" @click="toggle(i)">
          <span class="box">{{ checked.includes(i) ? '✓' : '' }}</span>{{ c }}
        </button>
      </section>
      <section v-if="tab === 'orig'" class="card">
        <pre class="orig quote">{{ e.original.text ?? '원문 텍스트 없음' }}</pre>
        <div class="row">
          <a class="btn btn-outline btn-sm" :href="e.original.uri" target="_blank" rel="noopener">원문 파일</a
          ><a class="btn btn-primary btn-sm" :href="e.original.applyUrl" target="_blank" rel="noopener">신청하러 가기</a>
        </div>
      </section>
      <p class="cap" style="margin-top: 12px">쉬운 해설은 이해를 돕기 위한 요약이에요. 정확한 자격은 원문과 신청 기관 안내를 따라요.</p>
    </template>
  </div>
</template>
<style scoped>
.sum p {
  font-size: 17px;
  margin: 0 0 10px;
  line-height: 1.7;
}
.ck {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  text-align: left;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: none;
  padding: 12px 4px;
  font: inherit;
  color: var(--fg);
  cursor: pointer;
  min-height: 44px;
}
.ck[aria-checked='true'] {
  color: var(--fg-3);
  text-decoration: line-through;
}
.box {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 1.5px solid var(--line-strong);
  display: grid;
  place-items: center;
  flex: none;
  font-weight: 800;
  color: #fff;
}
.ck[aria-checked='true'] .box {
  background: var(--ok-fg);
  border-color: var(--ok-fg);
}
.orig {
  white-space: pre-wrap;
  background: var(--surface-2);
  padding: 14px;
  border-radius: var(--r-sm);
  font-size: 15px;
}
</style>
