<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuth, homeFor } from '@/stores/auth';
import { toast } from '@/stores/toast';

const auth = useAuth();
const router = useRouter();
const loginId = ref('');
const password = ref('');
const err = ref('');
const busy = ref(false);
const idInput = ref<HTMLInputElement | null>(null);

/**
 * 테스트 계정 바로 들어가기 (2026-12-05 사용자 요청으로 복원, R2-8 수정).
 * 비밀번호가 이미 README에 공개된 시연 계정만 둔다. 관리자(운영자) 계정은 넣지 않는다:
 * 여기에 적은 값은 배포 JS에 그대로 공개되기 때문이다.
 */
const DEMO = [
  { id: 'demo', pw: 'demo1234!', role: '청년', desc: '혜택 찾기·캘린더' },
  { id: 'expert', pw: 'expert1234!', role: '전문가', desc: '검수 워크벤치' },
  { id: 'partner', pw: 'partner1234!', role: '제휴사', desc: '충남 지자체 성과' },
];

watch(
  () => auth.loginOpen,
  async (o) => {
    if (o) {
      err.value = '';
      await nextTick();
      idInput.value?.focus();
    }
  },
);

async function submit() {
  if (!loginId.value || !password.value) {
    err.value = '아이디와 비밀번호를 입력해 주세요';
    return;
  }
  busy.value = true;
  err.value = '';
  try {
    const u = await auth.login(loginId.value, password.value);
    toast(`${u.name}님, 반가워요`);
    const to = auth.redirect && auth.redirect !== '/' ? auth.redirect : homeFor(u);
    auth.redirect = null;
    password.value = '';
    router.push(to);
  } catch (e: any) {
    err.value = e.message;
  } finally {
    busy.value = false;
  }
}
function fill(d: (typeof DEMO)[number]) {
  loginId.value = d.id;
  password.value = d.pw;
  submit();
}
function close() {
  auth.loginOpen = false;
}
</script>

<template>
  <Teleport to="body">
    <div v-if="auth.loginOpen" class="scrim" @click.self="close" @keydown.esc="close">
      <div class="dlg" role="dialog" aria-modal="true" aria-labelledby="login-title">
        <div class="card-head">
          <h2 id="login-title" class="t2">로그인</h2>
          <button class="btn btn-ghost btn-sm" aria-label="닫기" @click="close">✕</button>
        </div>
        <form @submit.prevent="submit">
          <label class="field"
            ><span class="label">아이디</span
            ><input ref="idInput" v-model="loginId" class="input" autocomplete="username" data-testid="login-id"
          /></label>
          <label class="field"
            ><span class="label">비밀번호</span
            ><input v-model="password" class="input" type="password" autocomplete="current-password" data-testid="login-pw"
          /></label>
          <p v-if="err" class="err-line" role="alert">{{ err }}</p>
          <button class="btn btn-primary btn-block btn-lg" :disabled="busy" data-testid="login-submit">
            {{ busy ? '확인 중…' : '로그인' }}
          </button>
        </form>
        <p class="cap" style="text-align: center; margin: 12px 0 0">
          처음이신가요? <RouterLink to="/signup" @click="close">회원가입</RouterLink> (청년 계정으로 가입돼요)
        </p>
        <div class="demo">
          <div class="cap" style="font-weight: 700; margin-bottom: 6px">테스트 계정으로 바로 들어가기</div>
          <div class="grid g2" style="gap: 8px">
            <button v-for="d in DEMO" :key="d.id" class="demo-btn" type="button" @click="fill(d)">
              <span class="chip" :class="{ 전문가: 'warn', 제휴사: 'info', 청년: 'brand' }[d.role]">{{ d.role }}</span>
              <b class="mono">{{ d.id }}</b><span class="cap">{{ d.desc }}</span>
            </button>
          </div>
          <p class="cap" style="margin: 8px 0 0">운영자(관리자) 계정은 아이디·비밀번호를 직접 입력해 주세요.</p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.scrim {
  position: fixed;
  inset: 0;
  background: rgba(25, 24, 19, 0.42);
  z-index: 100;
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
  padding: 72px 20px 20px;
}
.dlg {
  background: var(--surface);
  border-radius: var(--r-lg);
  box-shadow: var(--e-3);
  width: 400px;
  max-width: 100%;
  padding: var(--s-6);
}
.err-line {
  background: var(--gate-bg);
  color: var(--gate-fg);
  border: 1.5px solid var(--gate-border);
  border-radius: var(--r-sm);
  padding: 10px 12px;
  font-size: 14px;
  font-weight: 600;
  margin: 0 0 12px;
}
.demo {
  margin-top: 20px;
  border-top: 1px solid var(--line);
  padding-top: 16px;
}
.demo-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  border: 1px solid var(--line);
  background: var(--surface);
  border-radius: var(--r-sm);
  padding: 10px;
  cursor: pointer;
  font: inherit;
  color: var(--fg);
  text-align: left;
  min-height: 44px;
}
.demo-btn:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}
@media (max-width: 640px) {
  .scrim {
    justify-content: center;
    padding: 64px 12px;
  }
}
</style>
