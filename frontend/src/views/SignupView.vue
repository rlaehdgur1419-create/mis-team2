<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/toast';

const auth = useAuth();
const router = useRouter();
const f = reactive({ loginId: '', password: '', name: '', email: '' });
const errs = ref<Record<string, string>>({});
const err = ref('');
async function submit() {
  errs.value = {};
  err.value = '';
  try {
    await auth.signup(f);
    toast('가입했어요. 프로필부터 채워 볼까요?');
    router.push('/profile');
  } catch (e: any) {
    err.value = e.message;
    for (const x of e.data?.fields ?? []) errs.value[x.path] = x.message;
  }
}
</script>
<template>
  <div class="page narrow">
    <div class="page-head">
      <div>
        <h1 class="t1">회원가입</h1>
        <p>청년 사용자 계정으로 가입돼요. 운영자·전문가·제휴사 권한은 운영자가 부여해요.</p>
      </div>
    </div>
    <form class="card" @submit.prevent="submit">
      <label class="field"
        ><span class="label">아이디<span class="req">*</span></span
        ><input v-model="f.loginId" class="input" :class="{ invalid: errs.loginId }" autocomplete="username" />
        <div class="help">영문 소문자·숫자 4~30자</div>
        <div v-if="errs.loginId" class="err">{{ errs.loginId }}</div></label
      >
      <label class="field"
        ><span class="label">비밀번호<span class="req">*</span></span
        ><input v-model="f.password" type="password" class="input" :class="{ invalid: errs.password }" autocomplete="new-password" />
        <div class="help">8자 이상</div>
        <div v-if="errs.password" class="err">{{ errs.password }}</div></label
      >
      <label class="field"
        ><span class="label">이름<span class="req">*</span></span
        ><input v-model="f.name" class="input" :class="{ invalid: errs.name }"
      /></label>
      <label class="field"
        ><span class="label">이메일<span class="req">*</span></span
        ><input v-model="f.email" type="email" class="input" :class="{ invalid: errs.email }" />
        <div class="help">암호화해서 저장하고 화면에는 가려서 보여 드려요</div>
        <div v-if="errs.email" class="err">{{ errs.email }}</div></label
      >
      <p v-if="err && !Object.keys(errs).length" class="err" style="color: var(--gate-strong); font-weight: 600">{{ err }}</p>
      <button class="btn btn-primary btn-lg btn-block">가입하기</button>
    </form>
  </div>
</template>
