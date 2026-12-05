<script setup lang="ts">
/**
 * 신청 사이트 링크 (R2-14). 소득분위 제약이 없으면 그냥 새 창으로 연다.
 * 제약이 있으면 경고창을 띄우고, '계속'을 누를 때만 사이트로 이동한다. '확인'은 창만 닫는다.
 */
import { nextTick, ref } from 'vue';

// 루트가 여러 개(링크 + 경고창 Teleport)라 class 등이 자동으로 전달되지 않는다. 링크·버튼에 직접 붙인다
defineOptions({ inheritAttrs: false });

const props = defineProps<{ href: string; limit?: { required: string; myBand?: string } | null }>();
const open = ref(false);
const okBtn = ref<HTMLButtonElement | null>(null);
let opener: HTMLElement | null = null;

async function ask(ev: MouseEvent) {
  opener = ev.currentTarget as HTMLElement;
  open.value = true;
  await nextTick();
  okBtn.value?.focus();
}
function close() {
  open.value = false;
  opener?.focus();
}
function proceed() {
  window.open(props.href, '_blank', 'noopener');
  close();
}
</script>

<template>
  <a v-if="!limit" v-bind="$attrs" :href="href" target="_blank" rel="noopener"><slot /></a>
  <button v-else v-bind="$attrs" type="button" data-testid="apply-limited" @click="ask"><slot /></button>
  <Teleport v-if="limit" to="body">
    <div v-if="open" class="scrim" @click.self="close" @keydown.esc.stop="close">
      <div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="al-title" aria-describedby="al-desc">
        <div class="ic" aria-hidden="true">⚠️</div>
        <h2 id="al-title" class="t3">소득분위 때문에 제약이 있습니다</h2>
        <p id="al-desc" class="desc">
          이 정책은 <b>{{ limit.required }}</b> 대상이에요.<template v-if="limit.myBand">
            내 소득분위(<b>{{ limit.myBand }}</b
            >)로는</template
          ><template v-else> 내 소득분위로는</template> 신청이 어려울 수 있어요.
        </p>
        <p class="cap">그래도 신청 사이트로 이동하려면 '계속'을 눌러 주세요.</p>
        <div class="acts">
          <button ref="okBtn" type="button" class="btn btn-outline" data-testid="apply-limited-ok" @click="close">확인</button>
          <button type="button" class="btn btn-primary" data-testid="apply-limited-continue" @click="proceed">계속 ↗</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.scrim {
  position: fixed;
  inset: 0;
  background: rgba(25, 24, 19, 0.42);
  z-index: 120;
  display: grid;
  place-items: center;
  padding: 16px;
}
.dlg {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: var(--e-3);
  width: 400px;
  max-width: 100%;
  padding: var(--s-6);
  text-align: center;
}
.ic {
  font-size: 32px;
  margin-bottom: 6px;
}
.desc {
  margin: 8px 0 6px;
}
.acts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 18px;
}
</style>
