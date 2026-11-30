<script setup lang="ts">
/** RBAC — 사용자 목록·역할 부여·활성화 (운영자=관리자 전용) */
import { onMounted, ref } from 'vue';
import { get, patch } from '@/api/client';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/toast';

const auth = useAuth();
const data = ref<any>(null);
const partners = ref<any[]>([]);
const role = ref('');
const kw = ref('');
const editing = ref<Record<number, { role: string; partnerId: number | null }>>({});
const ROLE_CLS: Record<string, string> = { 운영자: 'gate', 전문가: 'warn', 제휴사: 'info', 청년: 'brand' };

async function load() {
  data.value = await get('/admin/users', { role: role.value, q: kw.value });
}
onMounted(async () => {
  partners.value = (await get('/admin/roles')).partners;
  load();
});
function edit(u: any) {
  editing.value[u.user_id] = { role: u.role, partnerId: u.partner_id };
}
async function save(u: any) {
  const e = editing.value[u.user_id];
  try {
    await patch(`/admin/users/${u.user_id}`, { role: e.role, partnerId: e.role === '제휴사' ? e.partnerId : null });
    delete editing.value[u.user_id];
    toast(`${u.display_name}님 역할을 ${e.role}(으)로 바꿨어요`);
    load();
  } catch (x: any) {
    alert(x.message);
  }
}
async function toggleActive(u: any) {
  try {
    await patch(`/admin/users/${u.user_id}`, { isActive: !u.is_active });
    toast(u.is_active ? '계정을 비활성화했어요' : '계정을 활성화했어요');
    load();
  } catch (x: any) {
    alert(x.message);
  }
}
</script>
<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="t1">사용자·역할 관리</h1>
        <p>
          역할을 바꾸면 다음 요청부터 바로 권한이 바뀌어요. 역할별 권한은 <RouterLink to="/admin/roles">권한 관리</RouterLink>에서 편집해요.
        </p>
      </div>
      <div v-if="data" class="row">
        <span v-for="c in data.counts" :key="c.role" class="counter"
          >{{ c.role }} <b>{{ c.cnt }}</b></span
        >
      </div>
    </div>
    <div class="card">
      <form class="row" style="margin-bottom: 12px" @submit.prevent="load">
        <select v-model="role" class="select" style="width: 140px" @change="load">
          <option value="">모든 역할</option>
          <option v-for="r in ['운영자', '전문가', '제휴사', '청년']" :key="r">{{ r }}</option>
        </select>
        <input v-model="kw" class="input" style="width: 240px" aria-label="아이디·이름 검색" />
        <button class="btn btn-outline btn-sm">검색</button>
      </form>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>아이디</th>
              <th>이름</th>
              <th>이메일</th>
              <th>역할</th>
              <th>소속</th>
              <th>프로필</th>
              <th>최근 로그인</th>
              <th>상태</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u in data?.users" :key="u.user_id" :class="{ off: !u.is_active }">
              <td class="num cap">{{ u.user_id }}</td>
              <td class="mono">{{ u.login_id }}</td>
              <td>{{ u.display_name }}<span v-if="u.user_id === auth.user?.userId" class="chip brand">나</span></td>
              <td class="cap">{{ u.email }}</td>
              <td>
                <template v-if="editing[u.user_id]">
                  <select v-model="editing[u.user_id].role" class="select" style="height: 36px; width: 100px">
                    <option v-for="r in ['운영자', '전문가', '제휴사', '청년']" :key="r">{{ r }}</option>
                  </select>
                </template>
                <span v-else class="chip" :class="ROLE_CLS[u.role]">{{ u.role }}</span>
              </td>
              <td>
                <select
                  v-if="editing[u.user_id]?.role === '제휴사'"
                  v-model="editing[u.user_id].partnerId"
                  class="select"
                  style="height: 36px; width: 170px"
                >
                  <option :value="null" disabled>소속 선택</option>
                  <option v-for="p in partners" :key="p.partner_id" :value="p.partner_id">{{ p.name }}</option>
                </select>
                <span v-else class="cap">{{ u.partner_name ?? '-' }}</span>
              </td>
              <td>
                <span v-if="u.role === '청년'" class="chip" :class="u.matchable_flag ? 'ok' : 'gate'">{{
                  u.matchable_flag ? '완료' : u.matchable_flag === 0 ? 'G2' : '없음'
                }}</span>
              </td>
              <td class="cap num">{{ u.last_login_at?.slice(0, 16) ?? '-' }}</td>
              <td>
                <span class="chip" :class="u.is_active ? 'ok' : ''">{{ u.is_active ? '활성' : '비활성' }}</span>
              </td>
              <td class="acts">
                <template v-if="editing[u.user_id]"
                  ><button class="btn btn-primary btn-sm" @click="save(u)">저장</button
                  ><button class="btn btn-ghost btn-sm" @click="delete editing[u.user_id]">취소</button></template
                >
                <template v-else-if="u.user_id !== auth.user?.userId"
                  ><button class="btn btn-outline btn-sm" @click="edit(u)">역할 변경</button
                  ><button class="btn btn-ghost btn-sm" @click="toggleActive(u)">
                    {{ u.is_active ? '비활성화' : '활성화' }}
                  </button></template
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
<style scoped>
.off td {
  opacity: 0.55;
}
.acts {
  white-space: nowrap;
}
</style>
