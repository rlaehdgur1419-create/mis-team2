<script setup lang="ts">
/**
 * S4 쉬운 해설 (UC6): 정책 요약 히어로(혜택·D-Day·신청) + 자격 조건 카드 + 준비 체크리스트 + 원문.
 * 해설 생성 실패 시 '요약 미제공' + 원문 링크 폴백 (FR-026).
 */
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ApiError, get, post } from '@/api/client';
import VerifyBadge from '@/components/VerifyBadge.vue';
import IncomeGuide from '@/components/IncomeGuide.vue';
import ApplyLink from '@/components/ApplyLink.vue';
import { parseBand } from '@/data/medianIncome';

const route = useRoute();
const e = ref<any>(null);
const err = ref('');
/** R2-6 현재 판본이 없는 정책(원문 수집 실패 등) — 오류 대신 '해설 준비 중' 안내 */
const notReady = ref(false);
/** R2-11 안내 창에서 강조할 내 구간(두 분위 묶음). 해설 응답의 소득 제약 정보 → 없으면 마이데이터 화면과 같은 값 */
const myBand = ref<[number, number] | null>(null);
const loading = ref(true);
const tab = ref<'sum' | 'check' | 'orig'>('sum');
const checked = ref<number[]>([]);
const showRaw = ref(false);
const guideOpen = ref(false);
/** 소득 조건 'N분위 이하'의 N */
const incomeMax = computed(() => parseBand(parsed.value.facts.find((f) => f.label === '소득')?.value)?.[1] ?? null);

onMounted(async () => {
  try {
    e.value = await post('/explanations/compose', { policyId: Number(route.params.policyId) });
  } catch (x: any) {
    if (x instanceof ApiError && (x.status === 404 || x.code === 'NOT_FOUND')) notReady.value = true;
    else err.value = x.message;
  } finally {
    loading.value = false;
  }
  const saved = localStorage.getItem(`ypm.check.${route.params.policyId}`);
  if (saved) checked.value = JSON.parse(saved);
  myBand.value = parseBand(e.value?.incomeLimit?.myBand);
  if (!myBand.value && e.value) {
    const d = await get<any>('/mydata').catch(() => null);
    myBand.value = parseBand(d?.selfIncome?.band ?? d?.values?.find((v: any) => v.item === '소득분위')?.masked);
  }
});
/** R2-6 원문 텍스트가 있을 때만 원문 링크 3개를 그린다 (FR-206d) */
const hasOriginal = computed(() => !!e.value?.original?.uri && e.value?.original?.available !== false);
function toggle(i: number) {
  checked.value = checked.value.includes(i) ? checked.value.filter((x) => x !== i) : [...checked.value, i];
  localStorage.setItem(`ypm.check.${route.params.policyId}`, JSON.stringify(checked.value));
}

const CAT_ICON: Record<string, string> = { 주거: '🏠', 일자리: '💼', 금융: '💰', 교육: '🎓', 복지: '🤝', 문화: '🎨' };

/** 해설 문장을 자격 조건 카드로 나눈다. 알 수 없는 문장은 '알아 두기'로 남긴다 */
const RULES: { re: RegExp; icon: string; label: string; val: (m: RegExpMatchArray) => string }[] = [
  { re: /만\s*(\d+)세부터\s*(\d+)세까지/, icon: '🎂', label: '나이', val: (m) => `만 ${m[1]}~${m[2]}세` },
  { re: /^(.+?)에 주소지가/, icon: '📍', label: '거주지', val: (m) => m[1] },
  { re: /소득이\s*(.+?)여야/, icon: '💰', label: '소득', val: (m) => m[1] },
  { re: /가구원이\s*(\d+)명 이하/, icon: '👪', label: '가구', val: (m) => `${m[1]}명 이하 가구` },
  { re: /^(.+?) 상태인 분/, icon: '💼', label: '고용 형태', val: (m) => m[1] },
  { re: /^(.+?)에 살고 있어야/, icon: '🏡', label: '주거 형태', val: (m) => m[1] },
  {
    re: /신청 기간은\s*(.+?)이에요/,
    icon: '🗓️',
    label: '신청 기간',
    val: (m) => m[1].replace(/\d{4}-(\d{2})-(\d{2})/g, (_x, mo, d) => `${Number(mo)}월 ${Number(d)}일`),
  },
];
const parsed = computed(() => {
  const lines: string[] = (e.value?.summary ?? '')
    .split('\n')
    .map((l: string) => l.trim())
    .filter(Boolean);
  const facts: { icon: string; label: string; value: string }[] = [];
  const notes: string[] = [];
  let intro = '';
  lines.forEach((l, i) => {
    const r = RULES.find((x) => x.re.test(l));
    if (r) facts.push({ icon: r.icon, label: r.label, value: r.val(l.match(r.re)!) });
    else if (i === 0) intro = l;
    else notes.push(l);
  });
  return { intro, facts, notes };
});

/** 원문의 '항목: 내용' 줄을 표로 */
const origRows = computed(() =>
  ((e.value?.original?.text as string) ?? '')
    .split('\n')
    .map((l) => l.match(/^([^:：※]{1,12})[:：]\s*(.+)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ k: m[1].trim(), v: m[2].trim() })),
);
const origNotes = computed(() =>
  ((e.value?.original?.text as string) ?? '')
    .split('\n')
    .filter((l) => l.trim().startsWith('※'))
    .map((l) => l.replace(/^※\s*/, '')),
);

const total = computed(() => e.value?.checklist?.length ?? 0);
const pct = computed(() => (total.value ? Math.round((checked.value.length / total.value) * 100) : 0));
const ddayText = computed(() => {
  const d = e.value?.dday;
  if (d == null) return '상시';
  return d === 0 ? 'D-Day' : d < 0 ? '마감' : `D-${d}`;
});
const ddayTone = computed(() => {
  const d = e.value?.dday;
  return d == null || d < 0 ? 'n' : d <= 3 ? 'g' : d <= 7 ? 'w' : 'b';
});
</script>

<template>
  <div class="page narrow">
    <button class="btn btn-ghost btn-sm back" @click="$router.back()">← 돌아가기</button>

    <div v-if="loading" class="card skel" aria-busy="true">
      <div class="sk w40" />
      <div class="sk w70 big" />
      <div class="sk w55" />
    </div>
    <p v-if="err" class="fallback">↪ {{ err }}</p>
    <div v-if="notReady" class="fallback" role="status">
      <b>↪ 이 정책은 아직 해설을 준비 중이에요</b>
      <p style="margin: 6px 0 10px">공고 원문을 정리하고 있어요. 정리가 끝나면 쉬운 해설을 볼 수 있어요.</p>
      <RouterLink class="btn btn-outline btn-sm" to="/screening">혜택 결과로 돌아가기</RouterLink>
    </div>

    <template v-if="e">
      <!-- 히어로: 무엇을 받고, 언제까지, 어디서 신청하는지 -->
      <section class="hero card">
        <div class="hero-main">
          <div class="row meta">
            <span v-if="e.category" class="chip brand">{{ CAT_ICON[e.category] ?? '📌' }} {{ e.category }}</span>
            <span v-if="e.region" class="chip">📍 {{ e.region }}</span>
            <VerifyBadge v-if="e.verification" :status="e.verification" />
          </div>
          <h1 class="t1 title">{{ e.title }}</h1>
          <p class="agency">{{ e.agency }}</p>
          <p v-if="e.incomeLimit" class="limit-note" role="note">
            ⚠️ 이 정책은 <b>{{ e.incomeLimit.required }}</b> 대상이라 내 소득분위({{ e.incomeLimit.myBand }})로는 신청이 어려울 수 있어요.
            정책 정보는 그대로 볼 수 있어요.
            <button type="button" class="f-more" @click="guideOpen = true">ⓘ 소득분위 안내</button>
          </p>
          <div v-if="e.benefit" class="benefit">
            <span class="b-label">받을 수 있는 혜택</span>
            <b class="b-val">{{ e.benefit }}</b>
          </div>
        </div>
        <aside class="hero-side">
          <div class="dday" :class="ddayTone">
            <span class="dd-v num">{{ ddayText }}</span>
            <span class="dd-k">{{ e.deadline ? `${e.deadline} 마감` : '상시 모집' }}</span>
          </div>
          <ApplyLink v-if="e.original.applyUrl" class="btn btn-primary btn-lg cta" :href="e.original.applyUrl" :limit="e.incomeLimit"
            >신청하러 가기 ↗</ApplyLink
          >
          <a v-if="hasOriginal" class="btn btn-outline btn-sm" :href="e.original.uri" target="_blank" rel="noopener">원문 공고 파일</a>
          <span v-else class="cap no-orig">원문 없음 · 주관 기관 안내를 확인해 주세요</span>
        </aside>
      </section>

      <!-- 3단계 안내 -->
      <ol class="steps">
        <li :class="{ on: tab === 'sum' }" @click="tab = 'sum'">
          <span class="n">1</span>
          <div><b>자격 확인</b><span class="cap">내가 대상인지 살펴봐요</span></div>
        </li>
        <li :class="{ on: tab === 'check', done: total && checked.length === total }" @click="tab = 'check'">
          <span class="n">{{ total && checked.length === total ? '✓' : '2' }}</span>
          <div>
            <b>서류 준비</b><span class="cap num">{{ checked.length }} / {{ total }} 완료</span>
          </div>
        </li>
        <li :class="{ on: tab === 'orig' }" @click="tab = 'orig'">
          <span class="n">3</span>
          <div><b>원문·신청</b><span class="cap">공고 원문을 확인해요</span></div>
        </li>
      </ol>

      <div v-if="e.status === '실패' && tab !== 'orig'" class="fallback">
        <b>↪ 요약 미제공</b>
        <p style="margin: 6px 0 10px">이 공고는 쉬운 해설을 만들지 못했어요(원문 텍스트를 읽을 수 없음). 원문에서 직접 확인해 주세요.</p>
        <a v-if="hasOriginal" class="btn btn-outline btn-sm" :href="e.original.uri" target="_blank" rel="noopener">원문 공고 열기</a>
        <span v-else class="cap no-orig">원문 없음 · 주관 기관 안내를 확인해 주세요</span>
      </div>

      <!-- 1. 자격 확인 -->
      <section v-else-if="tab === 'sum'" class="card">
        <p v-if="parsed.intro" class="intro">💬 {{ parsed.intro }}</p>
        <h3 v-if="parsed.facts.length" class="sec-t">이런 분이 신청할 수 있어요</h3>
        <div class="facts">
          <div v-for="f in parsed.facts" :key="f.label" class="fact">
            <span class="f-ic" aria-hidden="true">{{ f.icon }}</span>
            <div>
              <span class="f-k">{{ f.label }}</span>
              <b class="f-v">{{ f.value }}</b>
              <button v-if="f.label === '소득'" type="button" class="f-more" @click="guideOpen = true">ⓘ 구간별 금액 보기</button>
            </div>
          </div>
        </div>
        <div v-if="parsed.notes.length" class="notes">
          <h3 class="sec-t">알아 두면 좋아요</h3>
          <p v-for="(n, i) in parsed.notes" :key="i" class="note">💡 {{ n }}</p>
        </div>
        <div class="next">
          <span>조건이 맞다면 서류를 준비해 볼까요?</span>
          <button class="btn btn-secondary btn-sm" @click="tab = 'check'">준비 체크리스트 →</button>
        </div>
      </section>

      <!-- 2. 서류 준비 -->
      <section v-else-if="tab === 'check'" class="card">
        <div class="prog">
          <div class="ring" :style="{ '--p': pct }">
            <span class="num">{{ pct }}%</span>
          </div>
          <div>
            <b>{{ checked.length === total && total ? '준비 끝! 이제 신청만 남았어요 🎉' : '하나씩 체크하며 준비해요' }}</b>
            <p class="cap" style="margin: 2px 0 0">{{ checked.length }} / {{ total }} 준비했어요 · 체크 상태는 이 기기에 저장돼요</p>
          </div>
        </div>
        <button v-for="(c, i) in e.checklist" :key="i" class="ck" role="checkbox" :aria-checked="checked.includes(i)" @click="toggle(i)">
          <span class="box">{{ checked.includes(i) ? '✓' : '' }}</span>
          <span class="ck-t">{{ c }}</span>
        </button>
        <div v-if="checked.length === total && total" class="next ok">
          <span>모든 준비를 마쳤어요.</span>
          <ApplyLink v-if="e.original.applyUrl" class="btn btn-primary btn-sm" :href="e.original.applyUrl" :limit="e.incomeLimit"
            >신청하러 가기 ↗</ApplyLink
          >
        </div>
      </section>

      <!-- 3. 원문 -->
      <section v-if="tab === 'orig'" class="card">
        <h3 class="sec-t" style="margin-top: 0">공고 원문 한눈에 보기</h3>
        <dl v-if="origRows.length" class="orig-tbl">
          <template v-for="r in origRows" :key="r.k">
            <dt>{{ r.k }}</dt>
            <dd>{{ r.v }}</dd>
          </template>
        </dl>
        <p v-for="(n, i) in origNotes" :key="i" class="warn-note">⚠️ {{ n }}</p>
        <button class="btn btn-ghost btn-sm" @click="showRaw = !showRaw">
          {{ showRaw ? '원문 텍스트 접기 ▲' : '원문 텍스트 그대로 보기 ▼' }}
        </button>
        <pre v-if="showRaw || !origRows.length" class="orig quote">{{ e.original.text ?? '원문 텍스트 없음' }}</pre>
        <div class="row" style="margin-top: 12px">
          <a v-if="hasOriginal" class="btn btn-outline btn-sm" :href="e.original.uri" target="_blank" rel="noopener">원문 파일</a
          ><span v-else class="cap no-orig">원문 없음 · 주관 기관 안내를 확인해 주세요</span
          ><ApplyLink v-if="e.original.applyUrl" class="btn btn-primary btn-sm" :href="e.original.applyUrl" :limit="e.incomeLimit"
            >신청하러 가기 ↗</ApplyLink
          >
        </div>
      </section>

      <p class="cap foot">
        ℹ️ 쉬운 해설은 이해를 돕기 위한 요약이에요. 정확한 자격은 원문과 신청 기관 안내를 따라요. · 공고 판본 {{ e.revision
        }}<template v-if="e.reused"> · 저장된 해설</template>
      </p>
    </template>
    <IncomeGuide :open="guideOpen" :my-band="myBand" :max-decile="incomeMax" @close="guideOpen = false" />
  </div>
</template>

<style scoped>
.no-orig {
  align-self: center;
  color: var(--fg-3);
}
.back {
  margin-bottom: 12px;
}
/* 히어로 */
.hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 220px;
  gap: 24px;
  padding: 24px;
  background: linear-gradient(135deg, var(--accent-soft) 0%, var(--surface) 60%); /* R2-10 다크에서도 어두운 시작색 */
  border-top: 4px solid var(--accent);
}
.meta {
  gap: 6px;
  flex-wrap: wrap;
}
.title {
  margin: 12px 0 4px;
}
.agency {
  margin: 0;
  color: var(--fg-3);
  font-weight: 600;
}
.benefit {
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: var(--r-md, 12px);
  background: var(--surface);
  box-shadow: var(--e-1);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.b-label {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--accent);
}
.b-val {
  font-size: 20px;
  letter-spacing: -0.02em;
}
.hero-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  justify-content: center;
}
.dday {
  border-radius: var(--r-md, 12px);
  padding: 16px;
  text-align: center;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  box-shadow: var(--e-1);
}
.dd-v {
  font-size: 34px;
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.1;
}
.dd-k {
  font-size: 13px;
  color: var(--fg-3);
  font-weight: 600;
  margin-top: 4px;
}
.dday.b .dd-v {
  color: var(--accent);
}
.dday.w {
  background: var(--warn-bg);
}
.dday.w .dd-v {
  color: var(--warn-fg);
}
.dday.g {
  background: var(--gate-bg);
}
.dday.g .dd-v {
  color: var(--gate-strong);
}
.dday.n .dd-v {
  color: var(--fg-3);
}
.hero-side :deep(.cta) {
  justify-content: center;
  text-align: center;
}
/* 3단계 */
.steps {
  list-style: none;
  padding: 0;
  margin: 16px 0;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.steps li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--r-md, 12px);
  background: var(--surface);
  border: 1.5px solid var(--line);
  cursor: pointer;
  transition: border-color 0.15s;
}
.steps li:hover {
  border-color: var(--brand-200);
}
.steps li div {
  display: flex;
  flex-direction: column;
}
.steps li.on {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.n {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-weight: 800;
  background: var(--surface-2);
  color: var(--fg-2);
  flex: none;
}
.steps li.on .n {
  background: var(--accent);
  color: var(--fg-inverse);
}
.steps li.done .n {
  background: var(--ok-fg);
  color: var(--fg-inverse);
}
/* 자격 */
.intro {
  font-size: 16.5px;
  line-height: 1.6;
  margin: 0 0 8px;
  padding: 12px 14px;
  background: var(--surface-2);
  border-radius: var(--r-sm);
}
.sec-t {
  font-size: 15px;
  margin: 18px 0 10px;
}
.limit-note {
  margin: 10px 0 0;
  padding: 10px 12px;
  border: 1.5px solid var(--gate-border);
  background: var(--gate-bg);
  color: var(--gate-fg);
  border-radius: var(--r-sm);
  font-size: 14px;
}
.f-more {
  align-self: flex-start;
  margin-top: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.f-more:hover {
  text-decoration: underline;
}
.facts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px;
}
.fact {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-md, 12px);
  background: var(--surface);
}
.fact div {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.f-ic {
  font-size: 22px;
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: var(--accent-soft);
  flex: none;
}
.f-k {
  font-size: 12.5px;
  color: var(--fg-3);
  font-weight: 600;
}
.f-v {
  font-size: 15.5px;
}
.note {
  margin: 0 0 6px;
  line-height: 1.6;
}
.next {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px dashed var(--line-strong);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  color: var(--fg-2);
  font-weight: 600;
}
.next.ok {
  color: var(--ok-fg);
}
/* 체크리스트 */
.prog {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 8px;
}
.ring {
  --p: 0;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  flex: none;
  display: grid;
  place-items: center;
  background:
    radial-gradient(closest-side, var(--surface) 76%, transparent 77%), conic-gradient(var(--ok-fg) calc(var(--p) * 1%), var(--surface-2) 0);
  font-weight: 800;
  font-size: 14px;
}
.ck {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  text-align: left;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--surface);
  padding: 12px 14px;
  margin-top: 8px;
  font: inherit;
  color: var(--fg);
  cursor: pointer;
  min-height: 48px;
  transition: background 0.15s;
}
.ck:hover {
  background: var(--n-25);
}
.ck[aria-checked='true'] {
  background: var(--ok-bg);
  border-color: var(--ok-border);
}
.ck[aria-checked='true'] .ck-t {
  color: var(--fg-3);
  text-decoration: line-through;
}
.box {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: 1.5px solid var(--line-strong);
  display: grid;
  place-items: center;
  flex: none;
  font-weight: 800;
  color: var(--fg-inverse);
}
.ck[aria-checked='true'] .box {
  background: var(--ok-fg);
  border-color: var(--ok-fg);
}
/* 원문 */
.orig-tbl {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  margin: 0 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  overflow: hidden;
}
.orig-tbl dt,
.orig-tbl dd {
  margin: 0;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
}
.orig-tbl dt {
  background: var(--surface-2);
  font-weight: 700;
  font-size: 13.5px;
  color: var(--fg-2);
}
.orig-tbl dt:last-of-type,
.orig-tbl dd:last-of-type {
  border-bottom: 0;
}
.warn-note {
  background: var(--warn-bg);
  color: var(--warn-fg);
  border-radius: var(--r-sm);
  padding: 10px 12px;
  font-size: 14px;
  margin: 0 0 10px;
}
.orig {
  white-space: pre-wrap;
  background: var(--surface-2);
  padding: 14px;
  border-radius: var(--r-sm);
  font-size: 14.5px;
}
.foot {
  margin-top: 14px;
}
/* 로딩 */
.skel {
  display: grid;
  gap: 12px;
  padding: 24px;
}
.sk {
  height: 14px;
  border-radius: 6px;
  background: var(--surface-2);
  animation: pulse 1.2s ease-in-out infinite;
}
.sk.big {
  height: 28px;
}
.w40 {
  width: 40%;
}
.w55 {
  width: 55%;
}
.w70 {
  width: 70%;
}
@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}
@media (max-width: 720px) {
  .hero {
    grid-template-columns: 1fr;
    padding: 18px;
  }
  .steps {
    gap: 6px;
  }
  .steps li {
    flex-direction: column;
    text-align: center;
    padding: 10px 6px;
    gap: 6px;
  }
  .steps li div {
    align-items: center;
  }
  .steps li .cap:not(.num) {
    display: none;
  }
  .orig-tbl {
    grid-template-columns: 90px minmax(0, 1fr);
  }
}
</style>
