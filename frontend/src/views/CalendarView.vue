<script setup lang="ts">
/** S5 마감 캘린더 (UC7): 달력(기본)·목록 보기, 날짜 선택 시 그날 일정 상세, D-Day, 변동 갱신 표시(이전 값 취소선), 인앱 대체 안내·재연동 */
import { computed, onMounted, ref, watch } from 'vue';
import { get, post, del } from '@/api/client';
import { toast } from '@/stores/toast';
import ProgressRail from '@/components/ProgressRail.vue';
import DdayChip from '@/components/DdayChip.vue';

const events = ref<any[]>([]);
/** 기본은 달력(월) 보기. 사용자가 고른 보기는 기억해 둔다 */
const view = ref<'list' | 'month'>(localStorage.getItem('ypm.calView') === 'list' ? 'list' : 'month');
watch(view, (v) => localStorage.setItem('ypm.calView', v));
const cursor = ref(new Date());
const loaded = ref(false);
async function load() {
  events.value = await get('/events');
  loaded.value = true;
}
onMounted(load);

const deadlines = computed(() => events.value.filter((e) => e.event_type === '신청마감'));
const fallbacks = computed(() => deadlines.value.filter((e) => e.reg_status === '인앱대체'));
const changed = computed(() => deadlines.value.filter((e) => e.prev_event_date && e.prev_event_date !== e.event_date));
const prevD = (e: any) =>
  e.prev_event_date ? e.d_day + Math.round((new Date(e.prev_event_date).getTime() - new Date(e.event_date).getTime()) / 864e5) : null;

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = keyOf(new Date());
const selected = ref(todayKey);
const MAX_IN_CELL = 3;

const byDate = computed(() => {
  const m = new Map<string, any[]>();
  for (const e of events.value) {
    const list = m.get(e.event_date) ?? [];
    list.push(e);
    m.set(e.event_date, list);
  }
  // 같은 날엔 신청마감을 먼저
  for (const list of m.values()) list.sort((a, b) => (a.event_type === '신청마감' ? -1 : 0) - (b.event_type === '신청마감' ? -1 : 0));
  return m;
});

/** 6주(42칸) 고정 달력: 앞뒤 달 날짜도 흐리게 채운다 */
const days = computed(() => {
  const y = cursor.value.getFullYear(),
    m = cursor.value.getMonth();
  const start = new Date(y, m, 1 - new Date(y, m, 1).getDay());
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = keyOf(d);
    return { key, d: d.getDate(), dow: d.getDay(), out: d.getMonth() !== m, evs: byDate.value.get(key) ?? [] };
  });
});
const monthCount = computed(() => days.value.filter((c) => !c.out).reduce((n, c) => n + c.evs.length, 0));
const selectedEvents = computed(() => byDate.value.get(selected.value) ?? []);
const selectedLabel = computed(() => {
  const [y, m, d] = selected.value.split('-').map(Number);
  const w = '일월화수목금토'[new Date(y, m - 1, d).getDay()];
  return `${m}월 ${d}일 (${w})`;
});
/** 선택한 날 이후 가장 가까운 일정 (선택한 날이 비어 있을 때 안내용) */
const nextEvent = computed(() => events.value.find((e) => e.event_date > selected.value));

const tone = (e: any) => (e.event_type === '신청마감' ? (e.d_day < 0 ? 'x' : e.d_day <= 3 ? 'g' : e.d_day <= 7 ? 'w' : 'b') : 'p');

function shift(n: number) {
  const c = new Date(cursor.value);
  c.setDate(1);
  c.setMonth(c.getMonth() + n);
  cursor.value = c;
}
function goToday() {
  cursor.value = new Date();
  selected.value = todayKey;
}
function pick(c: { key: string; out: boolean }) {
  selected.value = c.key;
  if (c.out) {
    const [y, m] = c.key.split('-').map(Number);
    cursor.value = new Date(y, m - 1, 1);
  }
}
function jumpTo(key: string) {
  const [y, m] = key.split('-').map(Number);
  cursor.value = new Date(y, m - 1, 1);
  selected.value = key;
}
async function cancel(e: any) {
  if (!confirm(`'${e.title}' 일정과 남은 알림을 취소할까요?`)) return;
  await del(`/events/${e.event_id}`);
  toast('일정을 취소했어요');
  load();
}
async function reconnect(e: any) {
  const r = await post(`/events/${e.event_id}/reconnect`);
  if (r.ok) {
    toast('외부 캘린더에 다시 등록했어요');
    load();
  } else alert(`재연동 실패: ${r.error}`);
}
</script>
<template>
  <div class="page">
    <ProgressRail :current="4" :done="[1, 2, 3]" />
    <div class="page-head">
      <div>
        <h1 class="t1">마감 캘린더</h1>
        <p>담은 정책 {{ deadlines.length }}건의 마감과 서류 준비 일정이에요. 마감이 바뀌면 바로 갱신해요.</p>
      </div>
      <div class="seg">
        <button :aria-pressed="view === 'month'" @click="view = 'month'">달력</button
        ><button :aria-pressed="view === 'list'" @click="view = 'list'">목록</button>
      </div>
    </div>
    <div v-for="e in changed" :key="'c' + e.event_id" class="info-box" style="margin-bottom: 8px">
      <b>마감이 앞당겨졌어요</b> — {{ e.title }} 마감이 {{ e.prev_event_date }} → {{ e.event_date }}로 바뀌었어요.
    </div>
    <div v-if="fallbacks.length" class="fallback" style="margin-bottom: 12px">
      <b>↪ 외부 캘린더 대신 인앱 캘린더에 등록했어요</b>
      <p class="cap" style="margin: 4px 0 8px">Google 캘린더 등록에 실패해 대체했어요. (UC7 E1) 알림은 앱에서 그대로 받아요.</p>
      <div class="row">
        <button v-for="e in fallbacks" :key="e.event_id" class="btn btn-outline btn-sm" @click="reconnect(e)">
          {{ e.title }} 외부 캘린더 재연동
        </button>
      </div>
    </div>
    <div v-if="loaded && !events.length" class="card empty">
      <p class="t3">아직 담은 일정이 없어요</p>
      <RouterLink to="/screening" class="btn btn-primary">혜택에서 일정 담기</RouterLink>
    </div>

    <div v-else-if="view === 'list'" class="card">
      <table class="table">
        <thead>
          <tr>
            <th>D-Day</th>
            <th>정책</th>
            <th>일정</th>
            <th>날짜</th>
            <th>등록</th>
            <th>다음 알림</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="e in events" :key="e.event_id">
            <td><DdayChip :dday="e.d_day" :prev="e.event_type === '신청마감' ? prevD(e) : null" /></td>
            <td>
              <b>{{ e.title }}</b>
              <div class="cap">{{ e.agency }}</div>
            </td>
            <td>
              <span class="chip" :class="e.event_type === '신청마감' ? 'brand' : ''">{{ e.event_type }}</span>
            </td>
            <td class="num">
              <s v-if="e.prev_event_date && e.prev_event_date !== e.event_date" class="cap">{{ e.prev_event_date }}</s> {{ e.event_date }}
            </td>
            <td>
              <span class="chip" :class="e.reg_status === '인앱대체' ? '' : 'ok'">{{
                e.reg_target === '외부' ? `${e.external_provider} 등록` : e.reg_status === '인앱대체' ? '↪ 인앱 대체' : '인앱'
              }}</span>
            </td>
            <td class="cap num">
              {{ e.next_noti ? e.next_noti.slice(5, 16) : '-' }}<template v-if="e.pending_noti"> ({{ e.pending_noti }}단계)</template>
            </td>
            <td><button v-if="e.event_type === '신청마감'" class="btn btn-ghost btn-sm" @click="cancel(e)">취소</button></td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else class="month">
      <section class="card cal-card">
        <div class="cal-head">
          <div class="row">
            <button class="btn btn-ghost btn-sm" aria-label="이전 달" @click="shift(-1)">‹</button>
            <h3 class="num ym">{{ cursor.getFullYear() }}년 {{ cursor.getMonth() + 1 }}월</h3>
            <button class="btn btn-ghost btn-sm" aria-label="다음 달" @click="shift(1)">›</button>
            <button class="btn btn-outline btn-sm" @click="goToday">오늘</button>
          </div>
          <span class="cap">이번 달 일정 {{ monthCount }}건</span>
        </div>
        <div class="cal" role="grid">
          <div v-for="(w, i) in ['일', '월', '화', '수', '목', '금', '토']" :key="w" class="wd" :class="{ sun: i === 0, sat: i === 6 }">
            {{ w }}
          </div>
          <button
            v-for="c in days"
            :key="c.key"
            type="button"
            class="cell"
            :class="{ out: c.out, today: c.key === todayKey, sel: c.key === selected, sun: c.dow === 0, sat: c.dow === 6 }"
            :aria-label="`${c.key} 일정 ${c.evs.length}건`"
            :aria-pressed="c.key === selected"
            @click="pick(c)"
          >
            <span class="dn num">{{ c.d }}</span>
            <span
              v-for="e in c.evs.slice(0, MAX_IN_CELL)"
              :key="e.event_id"
              class="ev"
              :class="tone(e)"
              :title="`${e.event_type} · ${e.title}`"
              >{{ e.event_type === '신청마감' ? '마감' : '서류' }} {{ e.title }}</span
            >
            <span v-if="c.evs.length > MAX_IN_CELL" class="more">+{{ c.evs.length - MAX_IN_CELL }}건 더</span>
          </button>
        </div>
        <div class="legend cap">
          <span><i class="ev g" />마감 D-3 이내</span><span><i class="ev w" />D-7 이내</span><span><i class="ev b" />마감 여유</span
          ><span><i class="ev p" />서류 준비</span>
        </div>
      </section>

      <aside class="card agenda">
        <h3>{{ selectedLabel }}<span v-if="selected === todayKey" class="chip brand" style="margin-left: 6px">오늘</span></h3>
        <p v-if="!selectedEvents.length" class="cap">
          이 날은 일정이 없어요.
          <template v-if="nextEvent">
            <br /><button class="linkish" @click="jumpTo(nextEvent.event_date)">
              다음 일정: {{ nextEvent.event_date }} {{ nextEvent.title }} →
            </button>
          </template>
        </p>
        <ul v-else class="ag">
          <li v-for="e in selectedEvents" :key="e.event_id" :class="tone(e)">
            <div class="row">
              <DdayChip :dday="e.d_day" :prev="e.event_type === '신청마감' ? prevD(e) : null" />
              <span class="chip" :class="e.event_type === '신청마감' ? 'brand' : ''">{{ e.event_type }}</span>
            </div>
            <b class="ag-t">{{ e.title }}</b>
            <span class="cap">{{ e.agency }}</span>
            <span v-if="e.prev_event_date && e.prev_event_date !== e.event_date" class="cap"
              >마감 변경: <s>{{ e.prev_event_date }}</s> → {{ e.event_date }}</span
            >
            <span v-if="e.next_noti" class="cap num">다음 알림 {{ e.next_noti.slice(5, 16) }}</span>
            <div class="row" style="margin-top: 6px">
              <RouterLink :to="`/explain/${e.policy_id}`" class="btn btn-secondary btn-sm">쉬운 해설</RouterLink>
              <button v-if="e.event_type === '신청마감'" class="btn btn-ghost btn-sm" @click="cancel(e)">일정 취소</button>
            </div>
          </li>
        </ul>
      </aside>
    </div>
  </div>
</template>
<style scoped>
.month {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 16px;
  align-items: start;
}
.cal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}
.ym {
  margin: 0 4px;
  min-width: 120px;
  text-align: center;
}
.cal {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  border-top: 1px solid var(--line);
  border-left: 1px solid var(--line);
}
.wd {
  text-align: center;
  font-size: 12.5px;
  color: var(--fg-3);
  font-weight: 700;
  padding: 6px 4px;
  background: var(--surface-2);
  border-right: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}
.sun {
  color: var(--gate-strong);
}
.sat {
  color: var(--accent); /* R2-10 토요일: 밝은 모드는 같은 brand-600, 다크는 대비 2.53 → 7.5 */
}
.cell {
  min-height: 104px;
  border: 0;
  border-right: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  background: var(--surface);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
  font: inherit;
  text-align: left;
  cursor: pointer;
  color: var(--fg);
}
.cell:hover {
  background: var(--n-25);
}
.cell.out {
  background: var(--n-25);
}
.cell.out .dn,
.cell.out .ev {
  opacity: 0.45;
}
.cell.sel {
  box-shadow: inset 0 0 0 2px var(--accent);
}
.dn {
  font-size: 12.5px;
  font-weight: 700;
  width: 24px;
  height: 24px;
  line-height: 24px;
  text-align: center;
  border-radius: 50%;
  color: var(--fg-2);
}
.cell.sun .dn {
  color: var(--gate-strong);
}
.cell.sat .dn {
  color: var(--accent); /* R2-10 토요일: 밝은 모드는 같은 brand-600, 다크는 대비 2.53 → 7.5 */
}
.cell.today .dn {
  background: var(--accent);
  color: var(--fg-inverse);
}
.ev {
  font-size: 11.5px;
  font-weight: 600;
  border-radius: 4px;
  line-height: 1.35;
  padding: 2px 5px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  word-break: keep-all;
  border-left: 3px solid transparent;
}
.ev.b {
  background: var(--accent-soft);
  color: var(--accent);
  border-left-color: var(--accent);
}
.ev.w {
  background: var(--warn-bg);
  color: var(--warn-fg);
  border-left-color: var(--warn-border);
}
.ev.g {
  background: var(--gate-bg);
  color: var(--gate-fg);
  border-left-color: var(--gate-border);
}
.ev.p {
  background: var(--surface-2);
  color: var(--fg-2);
  border-left-color: var(--n-300);
}
.ev.x {
  background: var(--surface-2);
  color: var(--fg-3);
  text-decoration: line-through;
}
.more {
  font-size: 11px;
  color: var(--fg-3);
  font-weight: 600;
  padding-left: 4px;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 10px;
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.legend i {
  width: 14px;
  height: 10px;
  padding: 0;
  border: 0;
}
.legend i.b {
  background: var(--accent);
}
.legend i.w {
  background: var(--warn-border);
}
.legend i.g {
  background: var(--gate-border);
}
.legend i.p {
  background: var(--n-300);
}
.agenda h3 {
  margin-top: 0;
  display: flex;
  align-items: center;
}
.ag {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}
.ag li {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-left: 4px solid var(--n-300);
  border-radius: var(--r-sm);
}
.ag li.b {
  border-left-color: var(--accent);
}
.ag li.w {
  border-left-color: var(--warn-border);
}
.ag li.g {
  border-left-color: var(--gate-border);
}
.ag-t {
  margin-top: 4px;
}
.linkish {
  border: 0;
  background: none;
  padding: 0;
  margin-top: 6px;
  font: inherit;
  color: var(--accent);
  cursor: pointer;
  text-align: left;
}
@media (max-width: 960px) {
  .month {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 640px) {
  .cell {
    min-height: 58px;
    align-items: center;
  }
  .ev {
    font-size: 0;
    height: 6px;
    width: 100%;
    padding: 0;
    border-left: 0;
  }
  .ev.b {
    background: var(--accent);
  }
  .ev.w {
    background: var(--warn-border);
  }
  .ev.g {
    background: var(--gate-border);
  }
  .ev.p {
    background: var(--n-300);
  }
  .more {
    font-size: 10px;
    padding: 0;
  }
}
</style>
