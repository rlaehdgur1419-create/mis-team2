<script setup lang="ts">
/**
 * C2 게이트 차단 블록 (FR-042~044, SD_05 C2): 사유 · 해제 주체 · 다음 행동.
 * 자동 닫힘·퇴장 애니메이션 없음. 등장 시 첫 행동 버튼으로 포커스, role="alert".
 * 해제 주체가 타 역할이면 다음 행동은 «요청»(C6) 스타일.
 */
import { nextTick, onMounted, ref } from 'vue';
const props = defineProps<{
  code: string;
  title: string;
  reason: string;
  releaser: string;
  other?: boolean;
  requested?: boolean;
  actionLabel?: string;
  noFocus?: boolean;
}>();
const emit = defineEmits<{ action: [] }>();
const btn = ref<HTMLButtonElement | null>(null);
onMounted(async () => {
  if (!props.noFocus) {
    await nextTick();
    btn.value?.focus();
  }
});
</script>

<template>
  <section class="gate" :class="{ sent: requested }" role="alert" :aria-label="`${code} 차단`">
    <div v-if="requested" class="wait">요청 전송됨 · {{ releaser }} 대기</div>
    <div class="head">
      <span class="bang" aria-hidden="true">!</span><span class="code mono">{{ code }}</span
      ><b>{{ title }}</b>
    </div>
    <dl>
      <div>
        <dt>사유</dt>
        <dd>{{ reason }}</dd>
      </div>
      <div>
        <dt>해제</dt>
        <dd>{{ releaser }}<template v-if="other"> (타 역할)</template></dd>
      </div>
    </dl>
    <div v-if="actionLabel || $slots.default" class="acts">
      <button
        v-if="actionLabel"
        ref="btn"
        class="btn btn-sm"
        :class="other ? ['btn-request', { sent: requested }] : 'btn-primary'"
        @click="emit('action')"
      >
        {{ other && requested ? '요청 취소' : actionLabel }}
      </button>
      <slot />
    </div>
  </section>
</template>

<style scoped>
.gate {
  background: var(--gate-bg);
  border: 1.5px solid var(--gate-border);
  border-radius: var(--r-md);
  padding: var(--s-4);
  color: var(--gate-fg);
}
.gate.sent {
  border-style: dashed;
}
.wait {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--warn-fg);
  margin-bottom: 6px;
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.head b {
  color: var(--gate-strong);
  font-size: 15.5px;
}
.bang {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--gate-border);
  color: var(--fg-inverse);
  display: grid;
  place-items: center;
  font-weight: 900;
  font-size: 14px;
}
.gate.sent .bang {
  background: var(--warn-border);
}
.code {
  background: var(--surface);
  border: 1px solid var(--gate-border);
  border-radius: 6px;
  padding: 0 6px;
  font-weight: 700;
}
dl {
  margin: 10px 0 0;
  display: grid;
  gap: 4px;
  font-size: 14px;
}
dl div {
  display: flex;
  gap: 10px;
}
dt {
  font-weight: 700;
  min-width: 34px;
}
dd {
  margin: 0;
}
.acts {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 12px;
}
</style>
