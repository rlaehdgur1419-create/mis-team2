<script setup lang="ts">
import AppHeader from '@/components/AppHeader.vue';
import LoginDialog from '@/components/LoginDialog.vue';
import { toasts } from '@/stores/toast';
import { status } from '@/stores/status';
</script>

<template>
  <AppHeader />
  <div v-if="status.degraded" class="outage" role="alert">
    <span class="outage-id mono" aria-hidden="true">!</span>
    <span><b>일시적으로 연결이 원활하지 않아요.</b> 입력하신 내용은 그대로 있어요. 연결되면 이 안내가 자동으로 사라져요.</span>
  </div>
  <main id="main">
    <RouterView v-slot="{ Component, route }">
      <Transition name="fade" mode="out-in"><component :is="Component" :key="route.path" /></Transition>
    </RouterView>
  </main>
  <LoginDialog />
  <div class="toasts" role="status" aria-live="polite">
    <TransitionGroup name="fade"
      ><div v-for="t in toasts" :key="t.id" class="toast">✓ {{ t.text }}</div></TransitionGroup
    >
  </div>
  <footer class="foot">
    <div class="page" style="padding-top: 0; padding-bottom: 0">
      청년정책매칭플랫폼 · 충남·대전·세종 우선 · 지원금 심사·선정은 각 지자체 권한이며 이 서비스는 정보 매칭만 제공해요.
    </div>
  </footer>
</template>

<style>
/* 전역 장애 배너 (SD_02 §13): 사라지지 않는 상단 고정 블록, 색 외 기호·문구로 구분 */
.outage {
  position: sticky;
  top: 0;
  z-index: 95;
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 10px 20px;
  background: var(--warn-bg);
  color: var(--warn-fg);
  border-bottom: 2px solid var(--warn-border);
  font-size: 14.5px;
}
.outage-id {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid currentColor;
  font-weight: 800;
}
.toasts {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 90;
}
.toast {
  background: var(--n-900);
  color: #fff;
  padding: 12px 18px;
  border-radius: var(--r-sm);
  box-shadow: var(--e-3);
  font-size: 14.5px;
  font-weight: 600;
}
.foot {
  border-top: 1px solid var(--line);
  padding: 20px 0;
  color: var(--fg-3);
  font-size: 13px;
}
</style>
