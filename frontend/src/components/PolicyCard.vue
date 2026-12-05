<script setup lang="ts">
/** 정책 카드 (SD_05 §09): 제목·기관·혜택·D-Day·검증 배지·근거 칩 */
import VerifyBadge from './VerifyBadge.vue';
import DdayChip from './DdayChip.vue';
import { useAuth } from '@/stores/auth';
defineProps<{ m: any }>();
defineEmits<{ evidence: []; explain: []; calendar: []; incomeGuide: [] }>();
const auth = useAuth();
const CAT_ICON: Record<string, string> = { 주거: '🏠', 일자리: '💼', 금융: '💰', 교육: '📚', 복지: '🤝', 문화: '🎭' };
</script>
<template>
  <article class="pc card">
    <div class="top">
      <span class="ic" aria-hidden="true">{{ CAT_ICON[m.category] ?? '📄' }}</span>
      <div class="ttl">
        <h3>{{ m.title }}</h3>
        <p class="cap">{{ m.agency }} · {{ m.region }}</p>
      </div>
      <DdayChip
        :dday="m.dday"
        :prev="
          m.prevDeadline ? Math.round((new Date(m.prevDeadline).getTime() - new Date(new Date().toDateString()).getTime()) / 864e5) : null
        "
      />
    </div>
    <p class="benefit">{{ m.benefit }}</p>
    <div class="row">
      <VerifyBadge :status="m.badge" />
      <span v-if="m.fit === '조건미확인'" class="chip warn">조건 미확인</span>
      <span v-if="m.incomeFit" class="chip ok">내 소득분위 신청 가능</span>
      <span v-if="m.incomeLimit" class="chip gate">소득 조건 제약</span>
      <button v-if="m.incomeFit || m.incomeLimit" type="button" class="chip" aria-label="소득분위 안내" @click="$emit('incomeGuide')">
        ⓘ 소득분위 안내
      </button>
      <button class="chip brand ev" @click="$emit('evidence')">§ 근거</button>
    </div>
    <p v-if="m.badge !== '검증됨' && auth.user?.isAdmin" class="note">미검증 룰셋 기반 · 검수 대기. 확인되면 알려드릴게요.</p>
    <p v-if="m.unmet" class="note warnline">확인 못 한 조건: {{ m.unmet }} — 마이데이터를 연동하면 정확해져요.</p>
    <p v-if="m.failed?.length" class="note">맞지 않는 조건: {{ m.failed.join(', ') }}</p>
    <p v-if="m.incomeLimit" class="note warnline">
      {{ m.incomeLimit.required }} 대상이라 내 소득분위로는 신청이 어려워요. 정책 정보는 볼 수 있어요.
    </p>
    <div class="row acts">
      <button class="btn btn-outline btn-sm" @click="$emit('explain')">쉬운 해설 보기</button>
      <button v-if="!m.eventId" class="btn btn-secondary btn-sm" @click="$emit('calendar')">📅 일정에 담기</button>
      <RouterLink v-else to="/calendar" class="chip ok">✓ 캘린더에 담김</RouterLink>
    </div>
  </article>
</template>
<style scoped>
.pc {
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition:
    box-shadow var(--t-base) var(--ease),
    transform var(--t-base) var(--ease);
}
.pc:hover {
  box-shadow: var(--e-2);
  transform: translateY(-1px);
}
.top {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}
.ic {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--surface-2);
  display: grid;
  place-items: center;
  font-size: 20px;
  flex: none;
}
.ttl {
  flex: 1;
  min-width: 0;
}
.ttl h3 {
  font-size: 16.5px;
  margin: 0;
}
.ttl .cap {
  margin: 2px 0 0;
}
.benefit {
  margin: 0;
  font-weight: 700;
  font-size: 15px;
}
.ev {
  border: 0;
  cursor: pointer;
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  min-height: 24px;
}
.note {
  margin: 0;
  font-size: 13px;
  color: var(--fg-3);
}
.warnline {
  color: var(--warn-fg);
}
.acts {
  margin-top: auto;
  padding-top: 4px;
}
</style>
