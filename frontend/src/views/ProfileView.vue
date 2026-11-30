<script setup lang="ts">
/** S1 프로필 (UC3, G2): 필수 4항목, 누락 시 차단 블록 + [해당 항목으로 이동] */
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get, post } from '@/api/client';
import { toast } from '@/stores/toast';
import GateBlock from '@/components/GateBlock.vue';
import ProgressRail from '@/components/ProgressRail.vue';
import LockedAction from '@/components/LockedAction.vue';

const router = useRouter();
const f = reactive<{ birthYm: string; age: number | null; residence: string; householdSize: number | null; employmentType: string }>({
  birthYm: '',
  age: null,
  residence: '',
  householdSize: null,
  employmentType: '',
});
const gate = ref<{ reason: string; missing: string[] } | null>(null);
const saving = ref(false);
const loaded = ref(false);
const REGIONS = [
  '충남 천안시',
  '충남 아산시',
  '충남 공주시',
  '충남 논산시',
  '충남 서산시',
  '충남 당진시',
  '충남 보령시',
  '충남 홍성군',
  '충남 계룡시',
  '대전 유성구',
  '대전 서구',
  '대전 중구',
  '대전 동구',
  '대전 대덕구',
  '세종 한솔동',
  '세종 도담동',
  '세종 조치원읍',
  '서울',
  '경기',
  '충북',
  '기타',
];
const LABEL: Record<string, string> = { age: '연령', residence: '거주지', householdSize: '가구원 수', employmentType: '고용형태' };
const missingNow = computed(() => Object.keys(LABEL).filter((k) => (f as any)[k] == null || (f as any)[k] === ''));
const lockReason = computed(() => (missingNow.value.length ? `${missingNow.value.map((k) => LABEL[k]).join('·')} 미입력 (BR-USR-01)` : ''));

onMounted(async () => {
  const r = await get('/profiles/me');
  if (r.profile)
    Object.assign(f, {
      birthYm: r.profile.birthYm ?? '',
      age: r.profile.age,
      residence: r.profile.residence ?? '',
      householdSize: r.profile.householdSize,
      employmentType: r.profile.employmentType ?? '',
    });
  if (r.gate) gate.value = { reason: r.gate.reason, missing: missingNow.value };
  loaded.value = true;
});
function onBirth() {
  if (/^\d{4}-\d{2}$/.test(f.birthYm)) {
    const [y, m] = f.birthYm.split('-').map(Number);
    const n = new Date();
    f.age = n.getFullYear() - y - (n.getMonth() + 1 < m ? 1 : 0);
  }
}
function focusMissing() {
  const k = gate.value?.missing[0] ?? missingNow.value[0];
  document.getElementById(`f-${k}`)?.focus();
}
async function save() {
  saving.value = true;
  try {
    await post('/profiles', { ...f, birthYm: f.birthYm || null, residence: f.residence || null, employmentType: f.employmentType || null });
    gate.value = null;
    toast('프로필을 저장했어요');
    await post('/matches/screen').catch(() => null);
    router.push('/mydata');
  } catch (e: any) {
    if (e.code === 'GATE_G2') gate.value = { reason: e.data.gate.reason, missing: e.data.gate.missing };
    else alert(e.message);
  } finally {
    saving.value = false;
  }
}
async function trySave() {
  if (missingNow.value.length) {
    await save();
  } else save();
}
</script>

<template>
  <div class="page narrow">
    <ProgressRail :current="1" :blocked="gate ? { step: 1, code: 'G2' } : null" />
    <div class="page-head">
      <div>
        <h1 class="t1">내 조건을 알려 주세요</h1>
        <p>네 가지만 있으면 받을 수 있는 혜택을 찾아 드려요.</p>
      </div>
    </div>
    <GateBlock
      v-if="gate"
      code="G2"
      title="필수 항목이 비어 있어 저장할 수 없어요"
      :reason="gate.reason"
      releaser="본인 재입력"
      action-label="해당 항목으로 이동"
      style="margin-bottom: 16px"
      @action="focusMissing"
    />
    <form v-if="loaded" class="card" novalidate @submit.prevent="trySave">
      <label class="field">
        <span class="label">출생 연월</span>
        <input id="f-birthYm" v-model="f.birthYm" class="input" type="month" @change="onBirth" />
        <div class="help">입력하면 만 나이를 자동으로 계산해요</div>
      </label>
      <label class="field">
        <span class="label">연령<span class="req">*</span></span>
        <input
          id="f-age"
          v-model.number="f.age"
          class="input num"
          type="number"
          min="15"
          max="99"
          :class="{ invalid: gate && f.age == null }"
        />
        <div class="help">주민등록 기준 만 나이</div>
      </label>
      <label class="field">
        <span class="label">거주지<span class="req">*</span></span>
        <select id="f-residence" v-model="f.residence" class="select" :class="{ invalid: gate && !f.residence }">
          <option value="" disabled></option>
          <option v-for="r in REGIONS" :key="r">{{ r }}</option>
        </select>
        <div class="help">주민등록상 주소지 · 충남·대전·세종 정책을 먼저 찾아요</div>
      </label>
      <label class="field">
        <span class="label">가구원 수<span class="req">*</span></span>
        <input
          id="f-householdSize"
          v-model.number="f.householdSize"
          class="input num"
          type="number"
          min="1"
          max="20"
          :class="{ invalid: gate && f.householdSize == null }"
        />
        <div class="help">본인 포함, 주민등록등본 기준</div>
        <div v-if="gate && f.householdSize == null" class="err">G2 · 가구원 수를 입력해 주세요</div>
      </label>
      <fieldset class="field" style="border: 0; padding: 0; margin: 0 0 16px">
        <legend class="label" style="font-weight: 650; margin-bottom: 6px">
          고용형태<span class="req" style="color: var(--gate-strong)">*</span>
        </legend>
        <div id="f-employmentType" class="seg" role="group" tabindex="-1">
          <button
            v-for="e in ['재직', '구직', '학생', '기타']"
            :key="e"
            type="button"
            :aria-pressed="f.employmentType === e"
            @click="f.employmentType = e"
          >
            {{ e }}
          </button>
        </div>
      </fieldset>
      <LockedAction
        :locked="!!gate && missingNow.length > 0"
        label="저장하고 다음"
        :reason="lockReason"
        block
        size="lg"
        :busy="saving"
        @click="trySave"
      />
      <p v-if="!gate && missingNow.length" class="cap" style="margin-top: 8px">
        아직 채우지 않은 항목: {{ missingNow.map((k) => LABEL[k]).join(', ') }}
      </p>
    </form>
  </div>
</template>
