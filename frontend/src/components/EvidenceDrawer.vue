<script setup lang="ts">
/** C5 출처 드로어 (FR-024): 화면 전환 없이 원천 공고·룰셋 버전·근거 문장. Esc 닫힘, 포커스 복귀 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import VerifyBadge from './VerifyBadge.vue';
import ApplyLink from './ApplyLink.vue';
import IncomeGuide from './IncomeGuide.vue';
import { parseBand } from '@/data/medianIncome';
import { useAuth } from '@/stores/auth';
const props = defineProps<{ data: any | null; loading?: boolean; myBand?: [number, number] | null }>();
const emit = defineEmits<{ close: [] }>();
const auth = useAuth();
const panel = ref<HTMLElement | null>(null);
/** R2-11 '소득: N분위 이하' 옆 구간별 금액 안내 창 */
const guideOpen = ref(false);
const guideMax = ref<number | null>(null);
const guideBand = () => props.myBand ?? parseBand(props.data?.incomeLimit?.myBand);
function openGuide(r: any) {
  guideMax.value = r.comparator === '<=' ? Number(r.threshold_num) : null;
  guideOpen.value = true;
}
const opener = document.activeElement as HTMLElement | null;
const onKey = (e: KeyboardEvent) => {
  // 안내 창(IncomeGuide) 안에서 누른 Esc는 안내 창만 닫는다 — 안내 창이 먼저 닫혀 guideOpen이 바뀐 뒤 여기 도달하므로 대상 위치로 판단
  const inGuide = (e.target as Element | null)?.closest?.('[aria-labelledby="ig-title"]');
  if (e.key === 'Escape' && !guideOpen.value && !inGuide) close();
};
function close() {
  emit('close');
  opener?.focus();
}
onMounted(async () => {
  document.addEventListener('keydown', onKey);
  await nextTick();
  panel.value?.focus();
});
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
const label = (r: any) => {
  const n = r.threshold_num,
    t = r.threshold_text;
  return (
    (
      {
        나이: `만 ${n}세 ${r.comparator === '>=' ? '이상' : '이하'}`,
        소득: `${n}분위 이하`,
        가구원수: `${n}명 ${r.comparator === '>=' ? '이상' : '이하'}`,
      } as any
    )[r.rule_type] ?? t
  );
};
</script>
<template>
  <Teleport to="body">
    <div class="scrim" @click.self="close">
      <aside ref="panel" class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-title" tabindex="-1">
        <div class="card-head">
          <span class="cap">§ 근거 보기</span><button class="btn btn-ghost btn-sm" aria-label="닫기" @click="close">✕</button>
        </div>
        <div v-if="loading || !data" class="empty">불러오는 중…</div>
        <template v-else>
          <h3 id="dr-title" class="t2">{{ data.policy.title }}</h3>
          <p class="cap">
            {{ data.policy.agency }} · {{ data.policy.source }} <span class="mono">{{ data.policy.externalCode }}</span>
          </p>
          <div class="row" style="margin: 10px 0">
            <VerifyBadge :status="data.ruleset.status" />
            <span class="chip mono">룰셋 v{{ data.ruleset.version }}</span>
            <span v-if="data.ruleset.confidence != null" class="chip mono">신뢰도 {{ Number(data.ruleset.confidence).toFixed(2) }}</span>
          </div>
          <div v-if="data.ruleset.status !== '검증됨' && auth.user?.isAdmin" class="info-box" style="margin-bottom: 12px">
            미검증 룰셋 기반 · 검수 대기<template v-if="data.ruleset.queuedAt"> ({{ data.ruleset.queuedAt.slice(0, 10) }} 큐 등록)</template
            >. 확인되면 알려드릴게요.
          </div>
          <h4 class="sec">판정 조건</h4>
          <ul class="checks">
            <li v-for="c in data.cond.checks" :key="c.ruleId" :class="c.outcome">
              <span class="o">{{ c.outcome === '충족' ? '✓' : c.outcome === '미충족' ? '✕' : '?' }}</span>{{ c.label
              }}<span class="cap">{{ c.outcome }}</span>
            </li>
          </ul>
          <h4 class="sec">추출 근거 문장</h4>
          <ul class="ev">
            <li v-for="r in data.rules" :key="r.rule_id">
              <span class="chip">{{ r.rule_type }}</span> <b>{{ label(r) }}</b>
              <button v-if="r.rule_type === '소득'" type="button" class="chip guide-btn" @click="openGuide(r)">ⓘ 구간별 금액</button>
              <blockquote class="quote">“{{ r.evidence_text || '근거 문장 없음' }}”</blockquote>
            </li>
          </ul>
          <h4 class="sec">원천 공고</h4>
          <p class="cap">{{ data.doc.fileType }} · 판본 {{ data.doc.revision }} · 수집 {{ data.doc.collectedAt }}</p>
          <pre class="orig quote">{{ data.doc.excerpt }}</pre>
          <div class="row">
            <a class="btn btn-outline btn-sm" :href="data.doc.uri" target="_blank" rel="noopener">원문 파일</a
            ><ApplyLink v-if="data.policy.applyUrl" class="btn btn-outline btn-sm" :href="data.policy.applyUrl" :limit="data.incomeLimit"
              >신청 페이지</ApplyLink
            >
          </div>
          <p class="cap" style="margin-top: 12px">판정 시각 {{ data.screenedAt }} — 판정 당시 룰셋 버전으로 고정 저장돼요.</p>
        </template>
      </aside>
    </div>
    <IncomeGuide :open="guideOpen" :my-band="guideBand()" :max-decile="guideMax" @close="guideOpen = false" />
  </Teleport>
</template>
<style scoped>
.guide-btn {
  margin-left: 6px;
  cursor: pointer;
}
.scrim {
  position: fixed;
  inset: 0;
  background: rgba(25, 24, 19, 0.32);
  z-index: 80;
  display: flex;
  justify-content: flex-end;
}
:root[data-theme='dark'] .scrim {
  background: rgba(0, 0, 0, 0.6); /* R2-10 어두운 바탕에서도 덮개가 보이게 */
}
.drawer {
  width: 480px;
  max-width: 100%;
  height: 100%;
  overflow: auto;
  background: var(--surface);
  box-shadow: var(--e-3);
  padding: var(--s-5);
  outline: none;
  animation: slide var(--t-slow) var(--ease);
}
@keyframes slide {
  from {
    transform: translateX(24px);
    opacity: 0.4;
  }
}
.sec {
  font-size: 14px;
  color: var(--fg-3);
  margin: 18px 0 8px;
}
.checks,
.ev {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 6px;
}
.checks li {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--surface-2);
  font-size: 14.5px;
}
.checks li .cap {
  margin-left: auto;
}
.checks .o {
  width: 20px;
  text-align: center;
  font-weight: 800;
}
.checks .충족 .o {
  color: var(--ok-fg);
}
.checks .미충족 {
  background: var(--gate-bg);
}
.checks .미충족 .o {
  color: var(--gate-strong);
}
.checks .미확인 {
  background: var(--warn-bg);
}
.checks .미확인 .o {
  color: var(--warn-fg);
}
.ev li {
  font-size: 14px;
}
blockquote {
  margin: 4px 0 0;
  padding: 6px 10px;
  border-left: 3px solid var(--line-strong);
  color: var(--fg-2);
  font-size: 14px;
}
.orig {
  white-space: pre-wrap;
  background: var(--surface-2);
  border-radius: var(--r-sm);
  padding: 12px;
  font-size: 13.5px;
  margin: 0 0 10px;
}
@media (max-width: 640px) {
  .drawer {
    width: 100%;
  }
}
</style>
