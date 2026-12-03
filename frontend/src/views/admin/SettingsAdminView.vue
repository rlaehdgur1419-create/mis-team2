<script setup lang="ts">
/**
 * 운영 설정 (T110) — 설계서가 정하지 않은 운영 상수를 재배포 없이 바꾼다 (spec '운영 설정값', plan D-08).
 * 기본값은 [제안값]이며 결정 주체의 확정이 필요하다 (T111). 변경은 즉시 적용되고 감사 로그에 남는다.
 */
import { onMounted, ref } from 'vue';
import { api, get } from '@/api/client';
import { toast } from '@/stores/toast';

type Row = { key: string; label: string; owner: string; value: any; default: any; overridden: boolean; updatedAt: string | null };
const rows = ref<Row[]>([]);
const draft = ref<Record<string, string>>({});
const errs = ref<Record<string, string>>({});

const show = (v: any) => (Array.isArray(v) ? v.join(', ') : String(v));
function parse(key: string, text: string, sample: any) {
  if (Array.isArray(sample)) {
    const parts = text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return typeof sample[0] === 'number' ? parts.map(Number) : parts;
  }
  return Number(text);
}
async function load() {
  const d = await get('/admin/settings');
  rows.value = d.settings;
  draft.value = Object.fromEntries(d.settings.map((r: Row) => [r.key, show(r.value)]));
  errs.value = {};
}
onMounted(load);

async function save(r: Row) {
  errs.value[r.key] = '';
  try {
    await api(`/admin/settings/${r.key}`, { method: 'PUT', body: { value: parse(r.key, draft.value[r.key], r.default) } });
    toast(`${r.label} 저장`);
    await load();
  } catch (e: any) {
    errs.value[r.key] = e.message;
  }
}
async function reset(r: Row) {
  try {
    await api(`/admin/settings/${r.key}`, { method: 'DELETE' });
    toast(`${r.label} 기본값 복원`);
    await load();
  } catch (e: any) {
    errs.value[r.key] = e.message;
  }
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="t1">운영 설정</h1>
        <p>설계서가 정하지 않은 운영 값. 저장 즉시 적용, 변경 이력은 감사 로그에 기록.</p>
      </div>
    </div>
    <p class="fallback" role="note">↪ 기본값은 모두 [제안값]. 출시 전 결정 주체의 확정 필요 (spec '운영 설정값').</p>
    <div class="card">
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>설정</th>
              <th>결정 주체</th>
              <th>현재 값</th>
              <th>기본값</th>
              <th>상태</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.key">
              <td>
                <b>{{ r.label }}</b><br /><span class="cap mono">{{ r.key }}</span>
              </td>
              <td class="cap">{{ r.owner }}</td>
              <td>
                <input
                  v-model="draft[r.key]"
                  class="input"
                  :class="{ invalid: errs[r.key] }"
                  :aria-label="`${r.label} 값`"
                  style="width: 180px"
                  @keyup.enter="save(r)"
                />
                <p v-if="errs[r.key]" class="cap" style="color: var(--gate-fg)" role="alert">{{ errs[r.key] }}</p>
              </td>
              <td class="num cap">{{ show(r.default) }}</td>
              <td>
                <span class="chip" :class="r.overridden ? 'brand' : ''">{{ r.overridden ? '변경됨' : '기본값' }}</span>
                <br v-if="r.updatedAt" /><span v-if="r.updatedAt" class="cap">{{ r.updatedAt }}</span>
              </td>
              <td class="row">
                <button class="btn btn-primary btn-sm" :disabled="draft[r.key] === show(r.value)" @click="save(r)">저장</button>
                <button v-if="r.overridden" class="btn btn-ghost btn-sm" @click="reset(r)">기본값</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="cap" style="margin-top: 10px">목록 값(알림 단계·우선 지역)은 쉼표로 구분.</p>
    </div>
  </div>
</template>
