<script setup lang="ts">
/** S5 마감 캘린더 (UC7): 월·목록 보기, D-Day, 변동 갱신 표시(이전 값 취소선), 인앱 대체 안내·재연동 */
import { computed, onMounted, ref } from 'vue';
import { get, post, del } from '@/api/client';
import { toast } from '@/stores/toast';
import ProgressRail from '@/components/ProgressRail.vue';
import DdayChip from '@/components/DdayChip.vue';

const events = ref<any[]>([]);
const view = ref<'list' | 'month'>('list');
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

const days = computed(() => {
  const y = cursor.value.getFullYear(),
    m = cursor.value.getMonth();
  const first = new Date(y, m, 1),
    start = first.getDay(),
    n = new Date(y, m + 1, 0).getDate();
  const cells: { d: number | null; key: string; evs: any[] }[] = [];
  for (let i = 0; i < start; i++) cells.push({ d: null, key: `b${i}`, evs: [] });
  for (let d = 1; d <= n; d++) {
    const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ d, key, evs: events.value.filter((e) => e.event_date === key) });
  }
  return cells;
});
const todayKey = new Date().toLocaleDateString('en-CA');
function shift(n: number) {
  const c = new Date(cursor.value);
  c.setMonth(c.getMonth() + n);
  cursor.value = c;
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
        <button :aria-pressed="view === 'list'" @click="view = 'list'">목록</button
        ><button :aria-pressed="view === 'month'" @click="view = 'month'">월</button>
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

    <div v-else class="card">
      <div class="card-head">
        <button class="btn btn-ghost btn-sm" @click="shift(-1)">‹</button>
        <h3 class="num">{{ cursor.getFullYear() }}년 {{ cursor.getMonth() + 1 }}월</h3>
        <button class="btn btn-ghost btn-sm" @click="shift(1)">›</button>
      </div>
      <div class="cal">
        <div v-for="w in ['일', '월', '화', '수', '목', '금', '토']" :key="w" class="wd">{{ w }}</div>
        <div v-for="c in days" :key="c.key" class="cell" :class="{ today: c.key === todayKey, blank: !c.d }">
          <span class="dn num">{{ c.d }}</span>
          <span
            v-for="e in c.evs"
            :key="e.event_id"
            class="ev"
            :class="e.event_type === '신청마감' ? (e.d_day <= 3 ? 'g' : e.d_day <= 7 ? 'w' : 'b') : 'p'"
            :title="e.title"
            >{{ e.event_type === '신청마감' ? '⏰' : '📄' }} {{ e.title }}</span
          >
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.cal {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}
.wd {
  text-align: center;
  font-size: 12.5px;
  color: var(--fg-3);
  font-weight: 700;
  padding: 4px;
}
.cell {
  min-height: 92px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}
.cell.blank {
  border: 0;
}
.cell.today {
  outline: 2px solid var(--accent);
}
.dn {
  font-size: 12px;
  color: var(--fg-3);
  font-weight: 700;
}
.ev {
  font-size: 11.5px;
  border-radius: 4px;
  padding: 1px 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ev.b {
  background: var(--accent-soft);
  color: var(--accent);
}
.ev.w {
  background: var(--warn-bg);
  color: var(--warn-fg);
}
.ev.g {
  background: var(--gate-bg);
  color: var(--gate-fg);
}
.ev.p {
  background: var(--surface-2);
  color: var(--fg-2);
}
@media (max-width: 640px) {
  .cell {
    min-height: 56px;
  }
  .ev {
    font-size: 0;
    height: 6px;
    padding: 0;
  }
}
</style>
