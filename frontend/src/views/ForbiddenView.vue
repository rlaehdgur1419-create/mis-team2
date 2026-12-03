<script setup lang="ts">
import { useAuth, homeFor } from '@/stores/auth';
const auth = useAuth();
</script>
<template>
  <div class="page narrow">
    <div class="card" style="text-align: center; padding: 48px 24px">
      <div style="font-size: 40px">🔒</div>
      <h1 class="t1" style="margin: 8px 0">이 화면을 볼 권한이 없어요</h1>
      <p class="muted">
        현재 역할: <b>{{ auth.user?.roleName ?? '비로그인' }}</b>. 권한이 필요하면 운영자에게 역할 부여를 요청해 주세요.
      </p>
      <RouterLink :to="homeFor(auth.user)" class="btn btn-primary" style="margin-top: 12px">내 화면으로 가기</RouterLink>
    </div>
  </div>
</template>
