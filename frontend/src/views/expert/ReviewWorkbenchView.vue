<script setup lang="ts">
/**
 * S6 검수 워크벤치 (행정 전문가, UC8): 큐 → 원문 대조 → 판정(적합·오매칭·보류) → 보정 규칙 영향 범위 → G4.
 * '적합' 판정이 곧 G1 해제. 오매칭은 사유 필수(BR-REV-01).
 */
import { computed, onMounted, reactive, ref } from 'vue';
import { get, post } from '@/api/client';
import { toast } from '@/stores/toast';
import GateBlock from '@/components/GateBlock.vue';
import VerifyBadge from '@/components/VerifyBadge.vue';
import LockedAction from '@/components/LockedAction.vue';

const qd = ref<any>(null);
const sel = ref<any>(null);
const tab = ref<'open' | 'done'>('open');
const f = reactive({
  verdict: '' as '' | '적합' | '오매칭' | '보류',
  reason: '',
  useCorr: false,
  reextract: false,
  ruleType: '나이',
  comparator: '<=',
  num: null as number | null,
  text: '',
});
const preview = ref<any[] | null>(null);
const busy = ref(false);
const result = ref<any>(null);

async function loadQueue() {
  qd.value = await get('/reviews/queue', { status: tab.value === 'done' ? 'done' : undefined });
}
async function open(t: any) {
  sel.value = await get(`/reviews/${t.review_id}`);
  Object.assign(f, { verdict: '', reason: '', useCorr: false, reextract: false, num: null, text: '' });
  preview.value = null;
  result.value = null;
  const first = sel.value.rules[0];
  if (first) Object.assign(f, { ruleType: first.rule_type, comparator: first.comparator ?? 'IN' });
}
onMounted(async () => {
  await loadQueue();
  if (qd.value.tasks[0]) open(qd.value.tasks[0]);
});

const cnt = (t: string) => qd.value?.counts.find((c: any) => c.sample_type === t)?.cnt ?? 0;
const isText = computed(() => ['거주', '고용형태', '주거형태'].includes(f.ruleType));
const corr = computed(() =>
  f.useCorr
    ? {
        ruleType: f.ruleType,
        comparator: isText.value ? 'IN' : f.comparator,
        thresholdNum: isText.value ? null : f.num,
        thresholdText: isText.value ? f.text : null,
      }
    : null,
);
const lock = computed(() => {
  if (!f.verdict) return '판정을 선택해 주세요';
  if (f.verdict === '오매칭' && !f.reason.trim()) return '오매칭 사유 미입력 (BR-REV-01)';
  if (f.useCorr && (isText.value ? !f.text : f.num == null)) return '보정 기준값 미입력';
  return '';
});
async function checkImpact() {
  preview.value = (await post('/corrections/preview', { policyId: sel.value.ruleset.policy_id, correction: corr.value })).affected;
}
async function submit() {
  busy.value = true;
  try {
    result.value = await post('/reviews/verdict', {
      reviewId: sel.value.task.review_id,
      verdict: f.verdict,
      reason: f.reason || null,
      correction: corr.value,
      reextract: f.reextract,
    });
    toast(f.verdict === '적합' ? '판정을 기록했어요 · 검증됨 전환과 G1 해제가 곧 반영돼요' : '판정을 기록했어요');
    await loadQueue();
    // 룰셋 전이는 M02가 이벤트로 처리한다(T105) → 반영된 상태를 한 번 더 불러온다
    setTimeout(loadQueue, 1500);
  } catch (e: any) {
    alert(e.message);
  } finally {
    busy.value = false;
  }
}
async function approve(c: any) {
  if (!confirm(`영향 정책 ${c.affected_policy_cnt}개의 판정이 바뀌어요. 재검토를 마치고 승인할까요?`)) return;
  await post(`/corrections/${c.correction_id}/approve`);
  toast('보정 규칙을 승인했어요 · 룰셋 반영과 재스크리닝이 곧 진행돼요');
  loadQueue();
  setTimeout(loadQueue, 1500);
}
const rl = (r: any) => (r.threshold_num != null ? `${r.comparator} ${r.threshold_num}` : `${r.comparator ?? ''} ${r.threshold_text ?? ''}`);
</script>

<template>
  <div class="page wide">
    <div class="page-head">
      <div>
        <h1 class="t1">검수 워크벤치 <span class="chip mono">S6</span></h1>
        <p>미검증 룰셋과 정기 표본을 원문과 대조해 판정해요. 적합 판정이 G1을 해제해요.</p>
      </div>
      <div v-if="qd" class="row">
        <span class="counter" :class="{ warn: cnt('미검증큐') }"
          >미검증 <b>{{ cnt('미검증큐') }}</b></span
        >
        <span class="counter" :class="{ warn: cnt('정기표본') }"
          >정기표본 <b>{{ cnt('정기표본') }}</b></span
        >
        <span class="counter" :class="{ gate: qd.corrections.length }"
          >G4 대기 <b>{{ qd.corrections.length }}</b></span
        >
        <span class="counter"
          >오늘 판정 <b>{{ qd.stat.today_done }}</b></span
        >
      </div>
    </div>

    <section v-if="qd?.corrections.length" class="stack" style="margin-bottom: 20px">
      <GateBlock
        v-for="c in qd.corrections"
        :key="c.correction_id"
        code="G4"
        :title="`보정 규칙이 ${c.affected_policy_cnt}개 정책 판정에 영향`"
        :reason="`${c.title}: ${c.content} (UC8 E1)`"
        releaser="행정 전문가 재검토 (본인)"
        action-label="영향 범위 재검토 후 승인"
        no-focus
        @action="approve(c)"
      >
        <details>
          <summary class="cap">영향 정책 {{ c.affected_policy_cnt }}개 보기</summary>
          <ul class="cap">
            <li v-for="p in JSON.parse(c.affected_policies)" :key="p.policy_id">{{ p.title }}</li>
          </ul>
        </details>
      </GateBlock>
    </section>

    <div class="wb">
      <aside class="card q">
        <div class="seg" style="margin-bottom: 10px">
          <button
            :aria-pressed="tab === 'open'"
            @click="
              tab = 'open';
              loadQueue();
            "
          >
            대기</button
          ><button
            :aria-pressed="tab === 'done'"
            @click="
              tab = 'done';
              loadQueue();
            "
          >
            완료
          </button>
        </div>
        <p v-if="qd && !qd.tasks.length" class="empty">검수할 건이 없어요</p>
        <button v-for="t in qd?.tasks" :key="t.review_id" class="qi" :class="{ on: sel?.task.review_id === t.review_id }" @click="open(t)">
          <div class="row">
            <span class="chip" :class="t.sample_type === '미검증큐' ? 'warn' : 'info'">{{ t.sample_type }}</span><VerifyBadge
              :status="t.verification_status"
              ops
            /><span v-if="t.requested" class="chip gate">요청됨</span>
          </div>
          <b>{{ t.title }}</b>
          <span class="cap">v{{ t.version }} · 신뢰도 {{ Number(t.confidence_score ?? 0).toFixed(2) }} · {{ t.task_status }}</span>
        </button>
      </aside>

      <section v-if="sel" class="detail">
        <div class="card">
          <div class="card-head">
            <div>
              <h2 class="t2">{{ sel.ruleset.title }}</h2>
              <p class="cap">
                {{ sel.ruleset.agency }} · <span class="mono">{{ sel.ruleset.external_code }}</span> · 룰셋 v{{ sel.ruleset.version }} ·
                신뢰도 {{ Number(sel.ruleset.confidence_score ?? 0).toFixed(3) }}
              </p>
            </div>
            <VerifyBadge :status="sel.ruleset.verification_status" ops />
          </div>
          <GateBlock
            v-if="sel.gate"
            code="G1"
            title="추출 미검증 — 자동 룰셋화 보류"
            :reason="sel.gate.reason"
            releaser="행정 전문가 검수 판정 (본인)"
            no-focus
            style="margin-bottom: 12px"
          />
          <div v-if="sel.sample" class="info-box" style="margin-bottom: 12px">
            정기 표본 · 사용자 조건 <b class="mono">{{ sel.sample.userCond }}</b> → 판정 <b>{{ sel.sample.fit }}</b>
            <span class="cap">(범주값만 표시, C7)</span>
          </div>
          <div class="cmp">
            <div>
              <h4 class="h4">공고 원문</h4>
              <pre class="orig quote">{{ sel.ruleset.raw_text ?? '원문 없음' }}</pre>
              <a :href="sel.ruleset.raw_uri" target="_blank" rel="noopener" class="cap">{{ sel.ruleset.file_type }} 원본 파일</a>
            </div>
            <div>
              <h4 class="h4">추출된 조건</h4>
              <p v-if="!sel.rules.length" class="fallback">
                ↪ 추출된 조건이 없어요 (파싱 실패). 재추출하거나 보정 규칙으로 직접 입력하세요.
              </p>
              <table v-else class="table">
                <tbody>
                  <tr v-for="r in sel.rules" :key="r.rule_id">
                    <td>
                      <span class="chip">{{ r.rule_type }}</span>
                    </td>
                    <td class="mono">{{ rl(r) }}</td>
                    <td class="cap quote">{{ r.evidence_text }}</td>
                  </tr>
                </tbody>
              </table>
              <ul v-if="sel.sample" class="sc">
                <li v-for="c in sel.sample.checks" :key="c.ruleId">
                  <span :class="c.outcome">{{ c.outcome }}</span> {{ c.label }}
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div v-if="sel.task.task_status !== '완료' && !result" class="card">
          <h3>판정</h3>
          <div class="seg" role="group" aria-label="판정">
            <button v-for="v in ['적합', '오매칭', '보류']" :key="v" :aria-pressed="f.verdict === v" @click="f.verdict = v as any">
              {{ v }}
            </button>
          </div>
          <template v-if="f.verdict === '오매칭'">
            <label class="field" style="margin-top: 14px"
              ><span class="label">오매칭 사유<span class="req">*</span></span
              ><textarea v-model="f.reason" class="input" :class="{ invalid: !f.reason.trim() }" maxlength="500" />
            </label>
            <label class="row cap"><input v-model="f.reextract" type="checkbox" /> 추출 오류 — 원문에서 다시 추출하기 (F-12)</label>
            <label class="row cap" style="margin-top: 6px"><input v-model="f.useCorr" type="checkbox" /> 판별 규칙 보정하기</label>
            <div v-if="f.useCorr" class="corr">
              <select v-model="f.ruleType" class="select">
                <option v-for="t in ['나이', '소득', '거주', '가구원수', '고용형태', '주거형태']" :key="t">{{ t }}</option>
              </select>
              <select v-if="!isText" v-model="f.comparator" class="select">
                <option>&gt;=</option>
                <option>&lt;=</option>
                <option>=</option>
              </select>
              <input v-if="!isText" v-model.number="f.num" type="number" class="input num" aria-label="기준값" />
              <input v-else v-model="f.text" class="input" aria-label="기준 목록(쉼표 구분)" />
              <button class="btn btn-outline btn-sm" type="button" :disabled="isText ? !f.text : f.num == null" @click="checkImpact">
                영향 범위 확인
              </button>
            </div>
            <div v-if="preview" style="margin-top: 10px">
              <GateBlock
                v-if="preview.length > 1"
                code="G4"
                :title="`보정 규칙이 ${preview.length}개 정책 판정에 영향`"
                reason="같은 기준을 쓰는 다른 정책도 바뀌어요 (UC8 E1) · 판정 후 승인 대기로 들어가요"
                releaser="행정 전문가 재검토"
                no-focus
              >
                <ul class="cap" style="margin: 0">
                  <li v-for="p in preview" :key="p.policy_id">{{ p.title }}</li>
                </ul>
              </GateBlock>
              <p v-else class="ok-box">이 정책에만 적용돼요. 판정과 함께 바로 반영해요.</p>
            </div>
          </template>
          <label v-if="f.verdict === '보류'" class="field" style="margin-top: 14px"
            ><span class="label">메모</span><textarea v-model="f.reason" class="input" maxlength="500" />
          </label>
          <div style="margin-top: 14px">
            <LockedAction
              :locked="!!lock"
              :label="f.verdict === '적합' ? '적합 판정 · G1 해제' : f.useCorr ? '판정 기록 · 보정 반영·재스크리닝' : '판정 기록'"
              :reason="lock"
              :busy="busy"
              @click="submit"
            />
          </div>
        </div>
        <div v-else-if="result" class="ok-box">
          ✓ 판정 {{ result.verdict }} 기록됨<template v-if="result.correction">
            · 보정 규칙 {{ result.correction.blocked ? 'G4 승인 대기' : '즉시 반영' }}</template
          ><template v-if="result.reextract"> · 원문 재추출 요청됨 (새 판본은 목록에 곧 나타나요)</template>
        </div>
        <div v-if="sel.verdicts.length" class="card">
          <h3>판정 이력</h3>
          <ul class="cap">
            <li v-for="v in sel.verdicts" :key="v.verdict_id">
              {{ v.decided_at }} · {{ v.display_name }} · <b>{{ v.verdict }}</b> {{ v.mismatch_reason ?? '' }}
            </li>
          </ul>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.wide {
  max-width: 1360px;
}
.wb {
  display: grid;
  grid-template-columns: 320px 1fr;
  gap: 16px;
  align-items: start;
}
.q {
  position: sticky;
  top: 80px;
  max-height: calc(100vh - 100px);
  overflow: auto;
  padding: 12px;
}
.qi {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  text-align: left;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--surface);
  padding: 10px;
  margin-bottom: 6px;
  cursor: pointer;
  font: inherit;
  color: var(--fg);
}
.qi.on {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.cmp {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.h4 {
  font-size: 13.5px;
  color: var(--fg-3);
  margin: 0 0 6px;
}
.orig {
  white-space: pre-wrap;
  background: var(--surface-2);
  border-radius: var(--r-sm);
  padding: 12px;
  font-size: 14px;
  margin: 0 0 4px;
}
.corr {
  display: grid;
  grid-template-columns: 1fr 0.7fr 1fr auto;
  gap: 8px;
  margin-top: 8px;
  align-items: center;
}
.sc {
  list-style: none;
  padding: 0;
  margin: 8px 0 0;
  font-size: 13.5px;
}
.sc .충족 {
  color: var(--ok-fg);
  font-weight: 700;
}
.sc .미충족 {
  color: var(--gate-strong);
  font-weight: 700;
}
.sc .미확인 {
  color: var(--warn-fg);
  font-weight: 700;
}
@media (max-width: 960px) {
  .wb,
  .cmp {
    grid-template-columns: 1fr;
  }
  .q {
    position: static;
    max-height: none;
  }
  .corr {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
