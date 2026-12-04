<script setup lang="ts">
/** D-Day 단계 색 (SD_05): 8일 이상 neutral · 4–7 warn · 0–3 gate · 변동 시 최신 값만 표시(테두리로 변경 여부 표시) */
import { computed } from 'vue';
const props = defineProps<{ dday: number | null | undefined; prev?: number | null }>();
const cls = computed(() => (props.dday == null ? '' : props.dday < 0 ? '' : props.dday <= 3 ? 'gate' : props.dday <= 7 ? 'warn' : ''));
const txt = (d: number) => (d === 0 ? 'D-Day' : d < 0 ? '마감' : `D-${d}`);
</script>
<template>
  <span v-if="dday != null" class="dd">
    <span
      class="chip num"
      :class="[cls, { changed: prev != null && prev !== dday }]"
      :title="prev != null && prev !== dday ? '마감일이 변경되었어요' : undefined"
      >{{ txt(dday) }}</span
    >
  </span>
  <span v-else class="chip">상시</span>
</template>
<style scoped>
.dd {
  display: inline-flex;
  gap: 4px;
  align-items: center;
}
.changed {
  outline: 1.5px solid var(--info-border);
}
</style>
