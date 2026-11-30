<script setup lang="ts">
import AppHeader from '@/components/AppHeader.vue';
import LoginDialog from '@/components/LoginDialog.vue';
import { toasts } from '@/stores/toast';
</script>

<template>
  <AppHeader />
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
