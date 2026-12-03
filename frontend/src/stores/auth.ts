import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { get, post, patch, tokenStore } from '@/api/client';

export interface User {
  userId: number;
  loginId: string;
  role: string;
  roleName: string;
  name: string;
  emailMasked: string;
  partnerId: number | null;
  partnerName: string | null;
  promoConsent: boolean;
  isAdmin: boolean;
  permissions: string[];
}

export const useAuth = defineStore('auth', () => {
  const user = ref<User | null>(null);
  const ready = ref(false);
  const loginOpen = ref(false);
  const redirect = ref<string | null>(null);
  const isLoggedIn = computed(() => !!user.value);
  const can = (...perms: string[]) => !!user.value && perms.some((p) => user.value!.permissions.includes(p));

  async function init() {
    if (tokenStore.get()) {
      try {
        user.value = (await get<{ user: User }>('/auth/me')).user;
      } catch {
        tokenStore.set(null);
      }
    }
    ready.value = true;
  }
  async function login(loginId: string, password: string) {
    const r = await post<{ token: string; user: User }>('/auth/login', { loginId, password });
    tokenStore.set(r.token);
    user.value = r.user;
    loginOpen.value = false;
    return r.user;
  }
  async function signup(b: { loginId: string; password: string; name: string; email: string }) {
    const r = await post<{ token: string; user: User }>('/auth/signup', b);
    tokenStore.set(r.token);
    user.value = r.user;
    return r.user;
  }
  async function logout() {
    try {
      await post('/auth/logout');
    } catch {
      /* 토큰 만료여도 로컬 로그아웃 */
    }
    tokenStore.set(null);
    user.value = null;
  }
  async function setPromo(consent: boolean) {
    user.value = (await patch<{ user: User }>('/auth/me/promo-consent', { consent })).user;
  }
  async function refresh() {
    if (tokenStore.get()) user.value = (await get<{ user: User }>('/auth/me')).user;
  }
  function openLogin(to?: string) {
    redirect.value = to ?? null;
    loginOpen.value = true;
  }
  function expire() {
    tokenStore.set(null);
    user.value = null;
    openLogin();
  }

  return { user, ready, loginOpen, redirect, isLoggedIn, can, init, login, signup, logout, setPromo, refresh, openLogin, expire };
});

/** 역할별 첫 화면 (FR-001 HOME 역할 분기) */
export function homeFor(u: User | null): string {
  if (!u) return '/';
  if (u.permissions.includes('collection:monitor')) return '/ops/collection';
  if (u.permissions.includes('review:work')) return '/expert/review';
  if (u.permissions.includes('partner:request')) return '/partner';
  return '/screening';
}
