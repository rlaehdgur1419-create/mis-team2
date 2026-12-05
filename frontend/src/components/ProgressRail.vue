<script setup lang="ts">
/** C1 진행 레일 (FR-045): 청년 여정 프로필→연동→스크리닝→캘린더. 막힌 단계는 게이트 ID 표시 */
const props = defineProps<{ current: number; blocked?: { step: number; code: string } | null; done?: number[] }>();
const STEPS = [
  { n: 1, label: '프로필', to: '/profile' },
  { n: 2, label: '연동', to: '/mydata' },
  { n: 3, label: '스크리닝', to: '/screening' },
  { n: 4, label: '캘린더', to: '/calendar' },
];
const state = (n: number) =>
  props.blocked?.step === n ? 'blocked' : n === props.current ? 'current' : props.done?.includes(n) || n < props.current ? 'done' : 'todo';
</script>
<template>
  <nav class="rail" aria-label="진행 단계">
    <RouterLink
      v-for="s in STEPS"
      :key="s.n"
      :to="s.to"
      class="step"
      :class="state(s.n)"
      :aria-current="s.n === current ? 'step' : undefined"
    >
      <span class="n num">{{ state(s.n) === 'done' ? '✓' : s.n }}</span>
      <span>{{ s.label }}</span>
      <span v-if="blocked?.step === s.n" class="chip gate mono">{{ blocked.code }}</span>
    </RouterLink>
  </nav>
</template>
<style scoped>
.rail {
  display: flex;
  gap: 6px;
  background: var(--surface);
  border-radius: var(--r-pill);
  padding: 5px;
  box-shadow: var(--e-1);
  overflow-x: auto;
  margin-bottom: var(--s-5);
}
.step {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 10px;
  border-radius: var(--r-pill);
  color: var(--fg-3);
  font-weight: 650;
  font-size: 14px;
  white-space: nowrap;
  text-decoration: none !important;
}
.n {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--surface-2);
  font-size: 12px;
}
.step.current {
  background: var(--accent-soft);
  color: var(--accent);
}
.step.current .n {
  background: var(--accent);
  color: var(--fg-inverse);
}
.step.done {
  color: var(--ok-fg);
}
.step.done .n {
  background: var(--ok-bg);
  color: var(--ok-fg);
}
.step.blocked {
  background: var(--gate-bg);
  color: var(--gate-strong);
  outline: 1.5px solid var(--gate-border);
}
.step.blocked .n {
  background: var(--gate-border);
  color: var(--fg-inverse);
}
</style>
