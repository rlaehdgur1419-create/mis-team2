<script setup lang="ts">
/** C4 잠긴 버튼: disabled 대신 aria-disabled, 자물쇠+점선, 아래에 차단 사유 상시 표시 (FR-043) */
const props = defineProps<{
  locked: boolean;
  label: string;
  reason?: string;
  block?: boolean;
  size?: 'sm' | 'lg';
  variant?: string;
  busy?: boolean;
}>();
const emit = defineEmits<{ click: [] }>();
const id = `lk-${Math.random().toString(36).slice(2, 8)}`;
function onClick() {
  if (!props.locked && !props.busy) emit('click');
}
</script>
<template>
  <div :class="{ 'lk-block': block }">
    <button
      type="button"
      class="btn"
      :class="[locked ? 'btn-locked' : (variant ?? 'btn-primary'), size ? `btn-${size}` : '', { 'btn-block': block }]"
      :aria-disabled="locked || busy ? 'true' : undefined"
      :aria-describedby="locked && reason ? id : undefined"
      @click="onClick"
    >
      <span v-if="locked" aria-hidden="true">🔒</span>{{ busy ? '처리 중…' : label }}
    </button>
    <p v-if="locked && reason" :id="id" class="lk-reason">{{ reason }}</p>
  </div>
</template>
<style scoped>
.lk-reason {
  margin: 6px 0 0;
  font-size: 12.5px;
  color: var(--gate-strong);
  font-weight: 600;
}
</style>
