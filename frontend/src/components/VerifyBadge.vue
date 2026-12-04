<script setup lang="ts">
/** C3 검증 상태 배지 — 아이콘+텍스트+색 3중 부호화.
 *  검증됨: 모두에게 표시 · 검증 필요: 관리자(운영자) 계정 또는 운영·검수 화면(ops)에서만 · 보류: 운영·검수 화면에서만 */
import { computed } from 'vue';
import { useAuth } from '@/stores/auth';
const props = defineProps<{ status: string; ops?: boolean }>();
const s = computed(() => {
  const v = props.status.replace(/\s/g, '');
  if (v === '검증됨') return { cls: 'ok', icon: '✓', label: '검증됨', tip: '행정 전문가 판정 완료' };
  if (v === '보류' && props.ops) return { cls: 'hold', icon: '⏸', label: '보류', tip: 'G1 자동 룰셋화 보류' };
  return { cls: 'warn', icon: '!', label: '검증 필요', tip: '미검증 룰셋 기반 · 검수 대기' };
});
const auth = useAuth();
const visible = computed(() => s.value.cls !== 'warn' || props.ops || !!auth.user?.isAdmin);
</script>
<template>
  <span v-if="visible" class="chip" :class="s.cls" :title="s.tip"
    ><span aria-hidden="true">{{ s.icon }}</span
    >{{ s.label }}</span
  >
</template>
