<script setup lang="ts">
/** 간단한 세로 막대(일별 추이). 값 라벨은 tabular, 색은 토큰만 사용 */
import { computed } from 'vue';
const props = defineProps<{ data: { label: string; values: number[] }[]; series: { name: string; color: string }[]; height?: number }>();
const h = computed(() => props.height ?? 140);
const max = computed(() => Math.max(1, ...props.data.map((d) => d.values.reduce((a, b) => a + b, 0))));
</script>
<template>
  <div>
    <div class="legend">
      <span v-for="s in series" :key="s.name"><i :style="{ background: s.color }" />{{ s.name }}</span>
    </div>
    <div class="bars" :style="{ height: h + 'px' }" role="img" :aria-label="`일별 추이 ${data.length}일`">
      <div
        v-for="d in data"
        :key="d.label"
        class="col"
        :title="`${d.label}: ${series.map((s, i) => `${s.name} ${d.values[i]}`).join(', ')}`"
      >
        <div class="stack" :style="{ height: (d.values.reduce((a, b) => a + b, 0) / max) * 100 + '%' }">
          <i v-for="(v, i) in d.values" :key="i" :style="{ flex: v, background: series[i].color }" />
        </div>
        <span class="lb num">{{ d.label.slice(8) }}</span>
      </div>
    </div>
  </div>
</template>
<style scoped>
.legend {
  display: flex;
  gap: 12px;
  font-size: 12.5px;
  color: var(--fg-3);
  margin-bottom: 8px;
}
.legend i {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  margin-right: 4px;
  vertical-align: -1px;
}
.bars {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  padding-bottom: 18px;
  position: relative;
}
.col {
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  position: relative;
}
.stack {
  width: 100%;
  max-width: 22px;
  display: flex;
  flex-direction: column-reverse;
  border-radius: 4px 4px 0 0;
  overflow: hidden;
  min-height: 2px;
  background: var(--surface-2);
}
.stack i {
  display: block;
}
.lb {
  position: absolute;
  bottom: -18px;
  font-size: 10.5px;
  color: var(--fg-3);
}
</style>
