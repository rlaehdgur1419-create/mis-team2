<script setup lang="ts">
/**
 * HOME — 서비스 전반 대시보드. 비로그인도 서비스 구조(P0~P5)·게이트 설명·공개 지표를 볼 수 있고,
 * 로그인하면 역할별 '내 할 일' 패널이 맨 위에 붙는다 (FR-001 역할 분기).
 * 게이트 현황·검수 적체·수집 상태는 운영자·전문가에게만 /dashboard/ops 로 불러온다 (FR-003, F-07).
 */
import { computed, onMounted, ref, watch } from 'vue';
import { get } from '@/api/client';
import { useAuth } from '@/stores/auth';
import VerifyBadge from '@/components/VerifyBadge.vue';
import DdayChip from '@/components/DdayChip.vue';
import BarChart from '@/components/BarChart.vue';

const auth = useAuth();
const o = ref<any>(null);
/** 운영 지표 (운영자·전문가만) */
const ops = ref<any>(null);
const canOps = computed(() => auth.can('collection:monitor') || auth.can('review:work'));
const mine = ref<any>(null);
const err = ref('');

const GATES = [
  { code: 'G0', name: '수집 실패', desc: '공공데이터 수집 실패 → 이번 주기 연기', who: '자동 (다음 주기)', screen: 'S0' },
  {
    code: 'G1',
    name: '추출 미검증',
    desc: '필수항목 누락·원문 파싱 실패 → 룰셋 자동 적용 차단 (신뢰도만 미달이면 검증 필요로 노출)',
    who: '행정 전문가 검수',
    screen: 'S0·S6',
  },
  { code: 'G2', name: '프로필 미충족', desc: '필수 4항목 누락 → 저장·매칭 차단', who: '본인 재입력', screen: 'S1' },
  { code: 'G3', name: '마이데이터 미동의', desc: '민감정보 수집 차단 (프로필만으로 폴백)', who: '본인 동의', screen: 'S2' },
  { code: 'G4', name: '보정 영향', desc: '보정 규칙이 다른 정책에 영향 → 반영 차단', who: '전문가 재검토', screen: 'S6' },
  { code: 'G5', name: '표본 부족', desc: '비식별 표본 부족 → 집계 제공 거부', who: '자동 (표본 누적)', screen: 'S7' },
];

const flow = computed(() => {
  const k = o.value?.kpi ?? {};
  return [
    {
      p: 'P0',
      title: '공고 수집·정형화',
      uc: 'UC1·UC2',
      metric: `${k.policies ?? '-'}건 수집`,
      sub: `${k.sources ?? '-'}개 출처 · 룰셋 검증 ${k.verified ?? '-'}건`,
      to: '/ops/collection',
      perm: 'collection:monitor',
      icon: '🛰️',
    },
    {
      p: 'P1',
      title: '온보딩·데이터 연동',
      uc: 'UC3·UC4',
      metric: `${k.matchable_profiles ?? '-'}명 프로필`,
      sub: `마이데이터 동의 ${k.mydata_users ?? '-'}명`,
      to: '/profile',
      perm: 'profile:manage',
      icon: '🪪',
    },
    {
      p: 'P2',
      title: '혜택 스크리닝·해설',
      uc: 'UC5·UC6',
      metric: `${k.matches ?? '-'}건 매칭`,
      sub: `${k.matched_users ?? '-'}명에게 적합 정책 · 해설 ${k.explanations ?? '-'}건`,
      to: '/screening',
      perm: 'match:screen',
      icon: '🔎',
    },
    {
      p: 'P3',
      title: '마감 캘린더·알림',
      uc: 'UC7',
      metric: `${k.calendar_events ?? '-'}건 등록`,
      sub: `알림 발송 ${k.notis_sent ?? '-'}건`,
      to: '/calendar',
      perm: 'calendar:manage',
      icon: '📅',
    },
    {
      p: 'P4',
      title: '검수·규칙 환류',
      uc: 'UC8',
      metric: ops.value ? `대기 ${ops.value.kpi.review_pending}건` : '전문가 표본 검수',
      sub: ops.value ? `판정 ${ops.value.kpi.verdicts} · 보정 ${ops.value.kpi.corrections}` : '오매칭은 규칙 보정으로 환류',
      to: '/expert/review',
      perm: 'review:work',
      icon: '🧑‍⚖️',
    },
    {
      p: 'P5',
      title: '제휴 성과·중개',
      uc: 'UC9',
      metric: `캠페인 ${k.campaigns ?? '-'}건`,
      sub: `제휴 ${k.partners ?? '-'}곳 · 참여 ${k.participations ?? '-'}명`,
      to: '/partner',
      perm: 'partner:request',
      icon: '🤝',
    },
  ];
});
const openOf = (c: string) => ops.value?.gates.find((g: any) => g.gate_code === c)?.open_cnt ?? 0;
const totalOf = (c: string) => ops.value?.gateTotals.find((g: any) => g.gate_code === c)?.total ?? 0;
const maxCat = computed(() => Math.max(1, ...(o.value?.categories ?? []).map((c: any) => c.cnt)));
const maxReg = computed(() => Math.max(1, ...(o.value?.regions ?? []).map((c: any) => c.cnt)));
const chart = computed(() =>
  (ops.value?.collection ?? []).map((d: any) => ({ label: d.day, values: [Number(d.new_cnt), Number(d.changed_cnt), Number(d.failed)] })),
);

async function loadOps() {
  ops.value = null;
  if (!canOps.value) return;
  try {
    ops.value = await get('/dashboard/ops');
  } catch (e: any) {
    err.value = e.message;
  }
}
async function loadMine() {
  mine.value = null;
  if (!auth.user) return;
  try {
    if (auth.can('match:screen')) {
      const [m, ev, pf] = await Promise.all([get('/matches'), get('/events'), get('/profiles/me')]);
      mine.value = { kind: 'youth', m, events: ev.filter((e: any) => e.event_type === '신청마감'), profile: pf };
    } else if (auth.can('collection:monitor')) {
      const g = await get('/gates');
      mine.value = { kind: 'ops', gates: g.open };
    } else if (auth.can('review:work')) {
      mine.value = { kind: 'expert', q: await get('/reviews/queue') };
    } else if (auth.can('partner:request')) {
      mine.value = { kind: 'partner', r: await get('/reports') };
    }
  } catch (e: any) {
    err.value = e.message;
  }
}
onMounted(async () => {
  try {
    o.value = await get('/dashboard/overview');
  } catch (e: any) {
    err.value = e.message;
  }
  loadMine();
  loadOps();
});
watch(
  () => auth.user?.userId,
  () => {
    loadMine();
    loadOps();
  },
);
</script>

<template>
  <div class="page">
    <!-- Hero -->
    <section class="hero">
      <div>
        <p class="eyebrow">충남·대전·세종 우선 · 전국 공공데이터</p>
        <h1 class="display">받을 수 있는 혜택을,<br /><span class="hl">쉬운 말</span>로 끝까지.</h1>
        <p class="lead">흩어진 청년 정책 공고를 모아 자격요건을 정리하고, 내 조건으로 받을 수 있는 혜택을 찾아 마감까지 챙겨 드려요.</p>
        <div class="row" style="margin-top: 18px">
          <RouterLink v-if="auth.can('match:screen')" to="/screening" class="btn btn-primary btn-lg">내 혜택 보기</RouterLink>
          <button v-else-if="!auth.isLoggedIn" class="btn btn-primary btn-lg" @click="auth.openLogin('/screening')">
            로그인하고 혜택 찾기
          </button>
          <RouterLink v-if="!auth.isLoggedIn" to="/signup" class="btn btn-outline btn-lg">회원가입</RouterLink>
        </div>
      </div>
      <div v-if="o" class="hero-stats">
        <div class="hs">
          <span class="v num">{{ o.kpi.open_policies }}</span><span class="k">지금 신청 가능한 정책</span>
        </div>
        <div class="hs">
          <span class="v num">{{ o.kpi.verified }}</span><span class="k">전문가가 검증한 자격요건</span>
        </div>
        <div class="hs">
          <span class="v num">{{ o.kpi.matched_users }}</span><span class="k">맞춤 혜택을 찾은 청년</span>
        </div>
        <div class="hs">
          <span class="v num">{{ o.kpi.calendar_events }}</span><span class="k">캘린더에 담은 마감</span>
        </div>
      </div>
    </section>

    <p v-if="err" class="fallback" role="status">↪ 일부 정보를 불러오지 못했어요: {{ err }}</p>

    <!-- 역할별 내 할 일 -->
    <section v-if="mine" class="card mine">
      <template v-if="mine.kind === 'youth'">
        <div class="card-head">
          <h3>{{ auth.user!.name }}님의 혜택 현황</h3>
          <RouterLink to="/screening" class="btn btn-secondary btn-sm">전체 보기</RouterLink>
        </div>
        <div v-if="mine.profile.gate" class="mini-gate">
          ! G2 · {{ mine.profile.gate.reason }} — <RouterLink to="/profile">프로필 채우기</RouterLink>
        </div>
        <div class="grid g4">
          <div class="kpi">
            <span class="k">받을 수 있는 혜택</span><span class="v">{{ mine.m.summary.fit }}<small>건</small></span>
          </div>
          <div class="kpi">
            <span class="k">조건 확인 필요</span><span class="v">{{ mine.m.summary.unknown }}<small>건</small></span>
          </div>
          <div class="kpi">
            <span class="k">7일 안에 마감</span
            ><span class="v" style="color: var(--gate-strong)">{{ mine.m.summary.urgent }}<small>건</small></span>
          </div>
          <div class="kpi">
            <span class="k">캘린더 일정</span><span class="v">{{ mine.events.length }}<small>건</small></span>
          </div>
        </div>
        <ul v-if="mine.events.length" class="dl">
          <li v-for="e in mine.events.slice(0, 4)" :key="e.event_id">
            <DdayChip :dday="e.d_day" /> <b>{{ e.title }}</b> <span class="cap">{{ e.event_date }} 마감</span>
          </li>
        </ul>
      </template>
      <template v-else-if="mine.kind === 'ops'">
        <div class="card-head">
          <h3>운영자 할 일</h3>
          <RouterLink to="/ops/collection" class="btn btn-secondary btn-sm">수집 모니터</RouterLink>
        </div>
        <p v-if="!mine.gates.length" class="ok-box">조치 필요 없음</p>
        <div class="row">
          <span
            v-for="g in GATES"
            :key="g.code"
            class="counter"
            :class="{ gate: mine.gates.filter((x: any) => x.gate_code === g.code).length }"
            ><span class="mono">{{ g.code }}</span
            ><b>{{ mine.gates.filter((x: any) => x.gate_code === g.code).length }}</b></span
          >
          <RouterLink to="/admin/users" class="btn btn-outline btn-sm">사용자·역할 관리</RouterLink>
        </div>
      </template>
      <template v-else-if="mine.kind === 'expert'">
        <div class="card-head">
          <h3>검수 대기</h3>
          <RouterLink to="/expert/review" class="btn btn-secondary btn-sm">워크벤치 열기</RouterLink>
        </div>
        <div class="row">
          <span v-for="c in mine.q.counts" :key="c.sample_type" class="counter warn"
            >{{ c.sample_type }} <b>{{ c.cnt }}</b></span
          >
          <span class="counter gate"
            >G4 보정 대기 <b>{{ mine.q.corrections.length }}</b></span
          >
          <span class="counter"
            >오늘 판정 <b>{{ mine.q.stat.today_done }}</b></span
          >
        </div>
      </template>
      <template v-else-if="mine.kind === 'partner'">
        <div class="card-head">
          <h3>{{ auth.user!.partnerName }} 성과</h3>
          <RouterLink to="/partner" class="btn btn-secondary btn-sm">리포트</RouterLink>
        </div>
        <div class="grid g4">
          <div class="kpi">
            <span class="k">캠페인</span><span class="v">{{ mine.r.campaigns.length }}</span>
          </div>
          <div class="kpi">
            <span class="k">노출</span><span class="v">{{ mine.r.totals.imp }}</span>
          </div>
          <div class="kpi">
            <span class="k">반응률</span><span class="v">{{ (mine.r.totals.responseRate * 100).toFixed(1) }}%</span>
          </div>
          <div class="kpi">
            <span class="k">참여율</span><span class="v">{{ (mine.r.totals.participationRate * 100).toFixed(1) }}%</span>
          </div>
        </div>
      </template>
    </section>

    <!-- 프로세스 흐름 P0~P5 -->
    <section class="sec">
      <div class="sec-head">
        <h2 class="t2">서비스는 이렇게 흘러가요</h2>
        <p class="muted">공고 수집부터 제휴 성과까지 6개 프로세스 · 유스케이스 9건</p>
      </div>
      <div class="flow">
        <component
          :is="auth.can(f.perm) ? 'RouterLink' : 'div'"
          v-for="(f, i) in flow"
          :key="f.p"
          :to="f.to"
          class="fstep card"
          :class="{ link: auth.can(f.perm) }"
        >
          <div class="row">
            <span class="chip brand mono">{{ f.p }}</span><span class="cap">{{ f.uc }}</span
            ><span class="spacer" /><span aria-hidden="true" class="fi">{{ f.icon }}</span>
          </div>
          <h3>{{ f.title }}</h3>
          <b class="num fm">{{ f.metric }}</b>
          <span class="cap">{{ f.sub }}</span>
          <span v-if="i < flow.length - 1" class="arrow" aria-hidden="true">→</span>
        </component>
      </div>
    </section>

    <div class="grid g3 sec">
      <!-- 마감 임박 -->
      <section class="card span2">
        <div class="card-head">
          <h3>마감 임박 정책</h3>
          <span class="cap">보류 룰셋 정책은 노출하지 않아요 (G1)</span>
        </div>
        <ul v-if="o" class="deadlines">
          <li v-for="d in o.deadlines" :key="d.policy_id">
            <!-- 해설 권한이 있으면 바로 쉬운 해설로, 비로그인이면 로그인 후 해설로 이동 -->
            <component
              :is="auth.can('explain:view') ? 'RouterLink' : !auth.isLoggedIn ? 'button' : 'div'"
              v-bind="
                auth.can('explain:view')
                  ? { to: `/explain/${d.policy_id}` }
                  : !auth.isLoggedIn
                    ? { type: 'button', onClick: () => auth.openLogin(`/explain/${d.policy_id}`) }
                    : {}
              "
              class="drow"
              :class="{ link: auth.can('explain:view') || !auth.isLoggedIn }"
              :title="auth.can('explain:view') || !auth.isLoggedIn ? '쉬운 해설 보기' : undefined"
            >
              <DdayChip :dday="d.dday" :prev="d.prev_dday" />
              <div class="dtt">
                <b>{{ d.title }}</b><span class="cap">{{ d.agency }} · {{ d.benefit_summary }}</span>
              </div>
              <VerifyBadge :status="d.verification_status" />
              <span v-if="auth.can('explain:view') || !auth.isLoggedIn" class="go" aria-hidden="true">›</span>
            </component>
          </li>
        </ul>
      </section>
      <!-- 룰셋 검증 (운영자·전문가 전용) -->
      <section v-if="ops" class="card">
        <h3>자격요건 룰셋 검증 상태</h3>
        <div class="stack">
          <div
            v-for="r in [
              { k: '검증됨', v: o?.kpi.verified ?? 0, c: 'var(--ok-fg)' },
              { k: '검증 필요', v: ops.kpi.needs_review, c: 'var(--warn-fg)' },
              { k: '보류 (G1)', v: ops.kpi.on_hold, c: 'var(--hold-fg)' },
            ]"
            :key="r.k"
          >
            <div class="row">
              <span>{{ r.k }}</span><span class="spacer" /><b class="num">{{ r.v }}</b>
            </div>
            <div class="bar">
              <i
                :style="{
                  width: (r.v / Math.max(1, (o?.kpi.verified ?? 0) + ops.kpi.needs_review + ops.kpi.on_hold)) * 100 + '%',
                  background: r.c,
                }"
              />
            </div>
          </div>
          <p class="cap">검증 필요 결과도 숨기지 않고 배지를 붙여 보여 주고, 검수 큐에 자동 등록해요.</p>
        </div>
      </section>
    </div>

    <!-- 게이트 보드 -->
    <section class="sec">
      <div class="sec-head">
        <h2 class="t2">품질·안전 게이트 G0–G5</h2>
        <p class="muted">게이트는 사라지지 않는 차단 블록으로 표시하고, 해제 주체만 풀 수 있어요.</p>
      </div>
      <div class="grid g3">
        <div v-for="g in GATES" :key="g.code" class="gcard card" :class="{ active: ops && openOf(g.code) }">
          <div class="row">
            <span class="gid mono">{{ g.code }}</span><b>{{ g.name }}</b
            ><span class="spacer" /><span class="cap">{{ g.screen }}</span>
          </div>
          <p class="cap" style="margin: 6px 0">{{ g.desc }}</p>
          <div v-if="ops" class="row">
            <span class="chip" :class="openOf(g.code) ? 'gate' : 'ok'">{{
              openOf(g.code) ? `차단 중 ${openOf(g.code)}` : '차단 없음'
            }}</span><span class="cap">누적 {{ totalOf(g.code) }} · 해제: {{ g.who }}</span>
          </div>
          <p v-else class="cap">해제: {{ g.who }}</p>
        </div>
      </div>
    </section>

    <div v-if="o" class="grid g3 sec">
      <section class="card">
        <h3>분야별 신청 가능 정책</h3>
        <div class="stack">
          <div v-for="c in o.categories" :key="c.category">
            <div class="row">
              <span>{{ c.category }}</span><span class="spacer" /><b class="num">{{ c.cnt }}</b>
            </div>
            <div class="bar"><i :style="{ width: (c.cnt / maxCat) * 100 + '%' }" /></div>
          </div>
        </div>
      </section>
      <section class="card">
        <h3>지역 분포</h3>
        <div class="stack">
          <div v-for="r in o.regions" :key="r.region">
            <div class="row">
              <span>{{ r.region }}</span><span v-if="['충남', '대전', '세종'].includes(r.region)" class="chip brand">우선</span
              ><span class="spacer" /><b class="num">{{ r.cnt }}</b>
            </div>
            <div class="bar">
              <i
                :style="{
                  width: (r.cnt / maxReg) * 100 + '%',
                  background: ['충남', '대전', '세종'].includes(r.region) ? 'var(--accent)' : 'var(--n-400)',
                }"
              />
            </div>
          </div>
        </div>
      </section>
      <section v-if="ops" class="card">
        <h3>최근 14일 수집</h3>
        <BarChart
          :data="chart"
          :series="[
            { name: '신규', color: 'var(--brand-500)' },
            { name: '변동', color: 'var(--brand-200)' },
            { name: '연기(G0)', color: 'var(--gate-border)' },
          ]"
        />
        <p v-if="ops.lastRun" class="cap">
          마지막 실행 {{ ops.lastRun.started_at }} · {{ ops.lastRun.name }} · {{ ops.lastRun.run_status }}
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.hero {
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: var(--s-8);
  align-items: center;
  padding: var(--s-8) 0 var(--s-8);
}
.eyebrow {
  color: var(--accent);
  font-weight: 700;
  font-size: 14px;
  margin: 0 0 8px;
}
.display {
  font-size: 40px;
}
.hl {
  color: var(--accent);
}
.lead {
  color: var(--fg-2);
  font-size: 17px;
  max-width: 520px;
  margin: 14px 0 0;
}
.hero-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.hs {
  background: var(--surface);
  border-radius: var(--r-lg);
  box-shadow: var(--e-1);
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.hs .v {
  font-size: 36px;
  font-weight: 800;
  letter-spacing: -0.03em;
  color: var(--accent);
  line-height: 1.15;
}
.hs .v small {
  font-size: 20px;
}
.hs .k {
  color: var(--fg-3);
  font-size: 13.5px;
  font-weight: 600;
}
.mine {
  margin-bottom: var(--s-6);
  border-left: 4px solid var(--accent);
}
.mine .kpi .v small {
  font-size: 15px;
  margin-left: 2px;
}
.mini-gate {
  background: var(--gate-bg);
  border: 1.5px solid var(--gate-border);
  color: var(--gate-fg);
  border-radius: var(--r-sm);
  padding: 8px 12px;
  font-weight: 600;
  font-size: 14px;
  margin-bottom: 12px;
}
.dl {
  list-style: none;
  padding: 0;
  margin: 14px 0 0;
  display: grid;
  gap: 6px;
}
.dl li {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 14.5px;
}
.sec {
  margin-top: var(--s-8);
}
.sec-head {
  margin-bottom: var(--s-4);
}
.sec-head p {
  margin: 4px 0 0;
}
.flow {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 14px;
}
.fstep {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--fg);
  text-decoration: none !important;
  padding: 16px;
}
.fstep.link:hover {
  box-shadow: var(--e-2);
  outline: 1.5px solid var(--brand-200);
}
.fstep h3 {
  font-size: 15px;
  margin: 2px 0 0;
}
.fi {
  font-size: 20px;
}
.fm {
  font-size: 18px;
  color: var(--accent);
}
.arrow {
  position: absolute;
  right: -13px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--n-400);
  font-weight: 800;
  z-index: 1;
}
.span2 {
  grid-column: span 2;
}
.deadlines {
  list-style: none;
  margin: 0;
  padding: 0;
}
.deadlines li {
  border-bottom: 1px solid var(--line);
}
.drow {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 8px;
  margin: 0 -8px;
  box-sizing: content-box;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  font: inherit;
  text-align: left;
  color: var(--fg);
  text-decoration: none !important;
}
.drow.link {
  cursor: pointer;
}
.drow.link:hover,
.drow.link:focus-visible {
  background: var(--surface-2);
}
.drow.link:hover b {
  color: var(--accent);
}
.go {
  color: var(--n-400);
  font-size: 20px;
  font-weight: 700;
}
.deadlines li:last-child {
  border-bottom: 0;
}
.dtt {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.gcard.active {
  outline: 1.5px solid var(--gate-border);
}
.gid {
  background: var(--surface-2);
  border-radius: 6px;
  padding: 1px 7px;
  font-weight: 700;
}
.gcard.active .gid {
  background: var(--gate-border);
  color: var(--fg-inverse);
}
@media (max-width: 1100px) {
  .flow {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .arrow {
    display: none;
  }
}
@media (max-width: 960px) {
  .hero {
    grid-template-columns: 1fr;
  }
  .span2 {
    grid-column: auto;
  }
  .display {
    font-size: 32px;
  }
}
@media (max-width: 640px) {
  .flow {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
