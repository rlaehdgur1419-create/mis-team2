<script setup lang="ts">
/** 감사 로그 (FR-046) + 열린 게이트 전체 */
import { onMounted, ref } from 'vue';
import { get } from '@/api/client';
const logs = ref<any[]>([]);
const gates = ref<any>(null);
onMounted(async () => {
  [logs.value, gates.value] = await Promise.all([get('/audit', { limit: 200 }), get('/gates')]);
});
</script>
<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="t1">감사 로그</h1>
        <p>권한 변경·민감정보 연동·검수 판정·제휴 반출 등 주요 행위 기록이에요.</p>
      </div>
    </div>
    <section v-if="gates" class="card" style="margin-bottom: 16px">
      <h3>열린 게이트 {{ gates.open.length }}건</h3>
      <div class="row">
        <span
          v-for="(m, code) in gates.meta"
          :key="code"
          class="counter"
          :class="{ gate: gates.open.some((g: any) => g.gate_code === code) }"
          ><span class="mono">{{ code }}</span> {{ m.name }} <b>{{ gates.open.filter((g: any) => g.gate_code === code).length }}</b></span
        >
      </div>
    </section>
    <div class="card table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>시각</th>
            <th>사용자</th>
            <th>행위</th>
            <th>대상</th>
            <th>상세</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in logs" :key="l.audit_id">
            <td class="cap num">{{ l.occurred_at }}</td>
            <td>
              {{ l.display_name ?? '시스템' }} <span v-if="l.role" class="cap">{{ l.role }}</span>
            </td>
            <td>
              <span class="chip" :class="{ gate: l.action.includes('권한'), warn: l.external_export }">{{ l.action }}</span>
            </td>
            <td class="cap mono">{{ l.target_type }}{{ l.target_id ? `#${l.target_id}` : '' }}</td>
            <td class="cap">{{ l.detail }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
