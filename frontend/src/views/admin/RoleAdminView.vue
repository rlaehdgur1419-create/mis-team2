<script setup lang="ts">
/** RBAC — 역할×권한 매트릭스 편집. 관리자 역할의 권한 관리 권한은 뺄 수 없음(잠금 방지) */
import { computed, onMounted, ref } from 'vue';
import { get, put } from '@/api/client';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/toast';

const auth = useAuth();
const d = ref<any>(null);
const draft = ref<Record<string, Set<string>>>({});
const dirty = ref<Set<string>>(new Set());
async function load() {
  d.value = await get('/admin/roles');
  draft.value = Object.fromEntries(
    d.value.roles.map((r: any) => [
      r.role_code,
      new Set(d.value.grants.filter((g: any) => g.role_code === r.role_code).map((g: any) => g.perm_code)),
    ]),
  );
  dirty.value = new Set();
}
onMounted(load);
const cats = computed(() => [...new Set((d.value?.perms ?? []).map((p: any) => p.category))] as string[]);
const locked = (role: any, perm: string) => !!role.is_admin && ['admin:roles', 'admin:users'].includes(perm);
function toggle(role: any, perm: string) {
  if (locked(role, perm)) return;
  const s = draft.value[role.role_code];
  if (s.has(perm)) s.delete(perm);
  else s.add(perm);
  dirty.value.add(role.role_code);
  dirty.value = new Set(dirty.value);
}
async function save() {
  try {
    for (const code of dirty.value) await put(`/admin/roles/${code}/permissions`, { perms: [...draft.value[code]] });
    toast('역할별 권한을 저장했어요');
    await auth.refresh();
    load();
  } catch (e: any) {
    alert(e.message);
  }
}
</script>
<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="t1">권한 관리 (RBAC)</h1>
        <p>역할마다 쓸 수 있는 기능을 정해요. 저장하면 해당 역할 사용자 모두에게 바로 적용돼요.</p>
      </div>
      <div class="row">
        <button class="btn btn-ghost" :disabled="!dirty.size" @click="load">되돌리기</button
        ><button class="btn btn-primary" :disabled="!dirty.size" @click="save">
          변경 저장 {{ dirty.size ? `(${dirty.size}개 역할)` : '' }}
        </button>
      </div>
    </div>
    <div v-if="d" class="grid g4" style="margin-bottom: 16px">
      <div v-for="r in d.roles" :key="r.role_code" class="card">
        <div class="row">
          <b>{{ r.name }}</b><span v-if="r.is_admin" class="chip gate">관리자</span>
        </div>
        <p class="cap" style="margin: 4px 0">{{ r.description }}</p>
        <span class="cap">사용자 {{ r.user_cnt }}명 · 권한 {{ draft[r.role_code]?.size }}개</span>
      </div>
    </div>
    <div v-if="d" class="card table-wrap">
      <table class="table mx">
        <thead>
          <tr>
            <th>권한</th>
            <th v-for="r in d.roles" :key="r.role_code" style="text-align: center">
              {{ r.role_code }}<span v-if="dirty.has(r.role_code)" class="chip warn" style="margin-left: 4px">변경</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-for="c in cats" :key="c">
            <tr class="cat">
              <td :colspan="d.roles.length + 1">{{ c }}</td>
            </tr>
            <tr v-for="p in d.perms.filter((x: any) => x.category === c)" :key="p.perm_code">
              <td>
                <b>{{ p.name }}</b>
                <div class="mono cap">{{ p.perm_code }}</div>
              </td>
              <td v-for="r in d.roles" :key="r.role_code" style="text-align: center">
                <button
                  class="cb"
                  role="checkbox"
                  :aria-checked="draft[r.role_code].has(p.perm_code)"
                  :aria-disabled="locked(r, p.perm_code) || undefined"
                  :aria-label="`${r.role_code} ${p.name}`"
                  @click="toggle(r, p.perm_code)"
                >
                  {{ locked(r, p.perm_code) ? '🔒' : draft[r.role_code].has(p.perm_code) ? '✓' : '' }}
                </button>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
      <p class="cap">🔒 관리자 역할의 사용자·권한 관리 권한은 잠금 방지를 위해 해제할 수 없어요.</p>
    </div>
  </div>
</template>
<style scoped>
.cat td {
  background: var(--surface-2);
  font-weight: 700;
  font-size: 13px;
  color: var(--fg-3);
}
.cb {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1.5px solid var(--line-strong);
  background: var(--surface);
  cursor: pointer;
  font-weight: 800;
  color: var(--fg-inverse);
}
.cb[aria-checked='true'] {
  background: var(--accent);
  border-color: var(--accent);
}
.cb[aria-disabled='true'] {
  background: var(--surface-2);
  border-style: dashed;
  cursor: not-allowed;
}
</style>
