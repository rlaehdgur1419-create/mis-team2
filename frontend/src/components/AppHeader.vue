<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useAuth } from '@/stores/auth';
import { get, post } from '@/api/client';

const auth = useAuth();
const router = useRouter();
const route = useRoute();
const menuOpen = ref(false);
const navOpen = ref(false);
const noticeOpen = ref(false);
const notices = ref<any[]>([]);
const unread = computed(() => notices.value.filter((n) => !n.is_read).length);

const NAV = [
  { to: '/', label: '대시보드', perm: null },
  { to: '/screening', label: '내 혜택', perm: 'match:screen' },
  { to: '/profile', label: '프로필', perm: 'profile:manage' },
  { to: '/mydata', label: '마이데이터', perm: 'mydata:manage' },
  { to: '/calendar', label: '마감 캘린더', perm: 'calendar:manage' },
  { to: '/ops/collection', label: '수집 모니터', perm: 'collection:monitor' },
  { to: '/expert/review', label: '검수 워크벤치', perm: 'review:work' },
  { to: '/partner', label: '제휴 성과', perm: 'partner:request' },
  { to: '/partner', label: '제휴 현황', perm: 'partner:admin' },
  { to: '/admin/users', label: '사용자·역할', perm: 'admin:users' },
  { to: '/admin/roles', label: '권한 관리', perm: 'admin:roles' },
  { to: '/admin/settings', label: '운영 설정', perm: 'admin:roles' },
  { to: '/admin/audit', label: '감사 로그', perm: 'audit:read' },
];
const items = computed(() => {
  const seen = new Set<string>();
  return NAV.filter((n) => (!n.perm || auth.can(n.perm)) && !seen.has(n.to) && seen.add(n.to));
});
const roleChip = computed(
  () => (({ 운영자: 'gate', 전문가: 'warn', 제휴사: 'info', 청년: 'brand' }) as Record<string, string>)[auth.user?.role ?? ''] ?? '',
);

async function loadNotices() {
  if (auth.isLoggedIn) notices.value = await get('/notices').catch(() => []);
}
async function readAll() {
  await post('/notices/read', {});
  notices.value.forEach((n) => (n.is_read = 1));
}
async function logout() {
  menuOpen.value = false;
  await auth.logout();
  router.push('/');
}
function toggleTheme() {
  const cur = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = cur;
  localStorage.setItem('ypm.theme', cur);
}
watch(() => auth.user?.userId, loadNotices);
watch(
  () => route.path,
  () => {
    navOpen.value = false;
    menuOpen.value = false;
    noticeOpen.value = false;
  },
);
onMounted(() => {
  loadNotices();
  setInterval(loadNotices, 60_000);
});
</script>

<template>
  <header class="hdr">
    <div class="hdr-in">
      <button class="hamb btn btn-ghost btn-sm" aria-label="메뉴" :aria-expanded="navOpen" @click="navOpen = !navOpen">☰</button>
      <RouterLink to="/" class="logo" aria-label="청년정책매칭 홈">
        <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="var(--brand-600)" />
          <path d="M9 17l5 5 9-11" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>청년정책매칭</span>
      </RouterLink>
      <nav class="nav" :class="{ open: navOpen }" aria-label="주 메뉴">
        <RouterLink
          v-for="n in items"
          :key="n.to + n.label"
          :to="n.to"
          class="nav-a"
          :class="{ on: n.to === '/' ? route.path === '/' : route.path.startsWith(n.to) }"
          >{{ n.label }}</RouterLink
        >
      </nav>
      <div class="right">
        <button class="btn btn-ghost btn-sm icon" aria-label="다크 모드 전환" @click="toggleTheme">◐</button>
        <template v-if="!auth.isLoggedIn">
          <RouterLink to="/signup" class="btn btn-ghost btn-sm hide-sm">회원가입</RouterLink>
          <button class="btn btn-primary btn-sm" data-testid="login-btn" @click="auth.openLogin()">로그인</button>
        </template>
        <template v-else>
          <div class="pop-wrap">
            <button
              class="btn btn-ghost btn-sm icon"
              :aria-label="`알림 ${unread}건`"
              @click="
                noticeOpen = !noticeOpen;
                menuOpen = false;
              "
            >
              🔔<span v-if="unread" class="dot num">{{ unread > 9 ? '9+' : unread }}</span>
            </button>
            <div v-if="noticeOpen" class="pop notices">
              <div class="card-head" style="padding: 12px 14px 0">
                <b>알림</b><button class="btn btn-ghost btn-sm" @click="readAll">모두 읽음</button>
              </div>
              <div v-if="!notices.length" class="empty" style="padding: 24px">새 알림이 없어요</div>
              <ul class="nlist">
                <li v-for="n in notices.slice(0, 12)" :key="n.notice_id" :class="{ unread: !n.is_read }">
                  <span
                    class="chip"
                    :class="{ 마감변동: 'info', 검증완료: 'ok', 재스크리닝: 'brand', 알림: 'warn' }[n.notice_type as string]"
                    >{{ n.notice_type }}</span
                  >
                  <b>{{ n.title }}</b>
                  <p>{{ n.body }}</p>
                  <span class="cap">{{ n.created_at }}</span>
                </li>
              </ul>
            </div>
          </div>
          <div class="pop-wrap">
            <button
              class="user-btn"
              data-testid="user-menu"
              :aria-expanded="menuOpen"
              @click="
                menuOpen = !menuOpen;
                noticeOpen = false;
              "
            >
              <span class="avatar">{{ auth.user!.name.slice(0, 1) }}</span>
              <span class="hide-sm">{{ auth.user!.name }}</span>
              <span class="chip" :class="roleChip">{{ auth.user!.role }}</span>
            </button>
            <div v-if="menuOpen" class="pop menu">
              <div class="me">
                <b>{{ auth.user!.name }}</b> <span class="cap">@{{ auth.user!.loginId }}</span>
                <div class="cap">
                  {{ auth.user!.roleName }}<template v-if="auth.user!.partnerName"> · {{ auth.user!.partnerName }}</template>
                </div>
                <div class="cap">{{ auth.user!.emailMasked }}</div>
              </div>
              <div class="cap" style="padding: 0 14px 8px">권한 {{ auth.user!.permissions.length }}개</div>
              <button class="mi" @click="logout">로그아웃</button>
            </div>
          </div>
        </template>
      </div>
    </div>
  </header>
</template>

<style scoped>
.hdr {
  position: sticky;
  top: 0;
  z-index: 50;
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: saturate(1.6) blur(10px);
  border-bottom: 1px solid var(--line);
}
.hdr-in {
  max-width: 1200px;
  margin: 0 auto;
  height: 64px;
  display: flex;
  align-items: center;
  gap: var(--s-4);
  padding: 0 var(--s-5);
}
.logo {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 800;
  font-size: 17px;
  color: var(--fg);
  letter-spacing: -0.02em;
  text-decoration: none !important;
  white-space: nowrap;
}
.nav {
  display: flex;
  gap: 2px;
  flex: 1;
  overflow-x: auto;
  scrollbar-width: none;
}
.nav-a {
  padding: 8px 12px;
  border-radius: var(--r-sm);
  color: var(--fg-2);
  font-weight: 600;
  font-size: 14.5px;
  white-space: nowrap;
  text-decoration: none !important;
}
.nav-a:hover {
  background: var(--surface-2);
}
.nav-a.on {
  color: var(--accent);
  background: var(--accent-soft);
}
.right {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}
.icon {
  width: 40px;
  padding: 0;
  position: relative;
}
.dot {
  position: absolute;
  top: 2px;
  right: 0;
  background: var(--gate-border);
  color: var(--fg-inverse);
  font-size: 10.5px;
  min-width: 18px;
  height: 18px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  padding: 0 4px;
}
.user-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  border-radius: var(--r-pill);
  padding: 4px 10px 4px 4px;
  font: inherit;
  font-weight: 650;
  font-size: 14px;
  color: var(--fg);
  cursor: pointer;
  min-height: 40px;
}
.avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--fg-inverse);
  display: grid;
  place-items: center;
  font-size: 13px;
}
.pop-wrap {
  position: relative;
}
.pop {
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  background: var(--surface);
  border-radius: var(--r-md);
  box-shadow: var(--e-3);
  min-width: 240px;
  z-index: 60;
  overflow: hidden;
}
.me {
  padding: 14px;
}
.mi {
  display: block;
  width: 100%;
  text-align: left;
  border: 0;
  border-top: 1px solid var(--line);
  background: none;
  padding: 12px 14px;
  font: inherit;
  color: var(--gate-strong);
  font-weight: 600;
  cursor: pointer;
}
.mi:hover {
  background: var(--surface-2);
}
.notices {
  width: 360px;
  max-height: 70vh;
  overflow: auto;
}
.nlist {
  list-style: none;
  margin: 0;
  padding: 6px 0;
}
.nlist li {
  padding: 10px 14px;
  border-top: 1px solid var(--line);
  font-size: 14px;
}
.nlist li.unread {
  background: var(--accent-soft);
}
.nlist b {
  display: block;
  margin-top: 4px;
}
.nlist p {
  margin: 2px 0;
  color: var(--fg-2);
  font-size: 13px;
}
.hamb {
  display: none;
}
@media (max-width: 900px) {
  .hamb {
    display: inline-flex;
  }
  .nav {
    display: none;
    position: absolute;
    top: 64px;
    left: 0;
    right: 0;
    background: var(--surface);
    flex-direction: column;
    padding: 8px;
    box-shadow: var(--e-2);
  }
  .nav.open {
    display: flex;
  }
  .hide-sm {
    display: none;
  }
  .notices {
    width: calc(100vw - 32px);
    right: -60px;
  }
}
/* SC-212 (2차): 폭 360px에서 로그인 상태 헤더가 넘쳐 가로 스크롤이 생기던 문제. 역할 칩은 사용자 메뉴 안에서 보인다 */
@media (max-width: 420px) {
  .user-btn .chip {
    display: none;
  }
  .user-btn {
    padding-right: 4px;
  }
  .right {
    gap: 2px;
  }
}
</style>
