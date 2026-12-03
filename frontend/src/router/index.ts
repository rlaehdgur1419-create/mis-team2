import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { useAuth } from '@/stores/auth';

declare module 'vue-router' {
  interface RouteMeta {
    perm?: string[];
    title?: string;
    public?: boolean;
  }
}

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: () => import('@/views/HomeView.vue'), meta: { public: true, title: '대시보드' } },
  { path: '/signup', component: () => import('@/views/SignupView.vue'), meta: { public: true, title: '회원가입' } },
  { path: '/profile', component: () => import('@/views/ProfileView.vue'), meta: { perm: ['profile:manage'], title: '프로필' } },
  { path: '/mydata', component: () => import('@/views/MydataConsentView.vue'), meta: { perm: ['mydata:manage'], title: '마이데이터' } },
  { path: '/screening', component: () => import('@/views/ScreeningView.vue'), meta: { perm: ['match:screen'], title: '내 혜택' } },
  { path: '/explain/:policyId', component: () => import('@/views/ExplainView.vue'), meta: { perm: ['explain:view'], title: '쉬운 해설' } },
  { path: '/calendar', component: () => import('@/views/CalendarView.vue'), meta: { perm: ['calendar:manage'], title: '마감 캘린더' } },
  {
    path: '/ops/collection',
    component: () => import('@/views/ops/CollectionMonitorView.vue'),
    meta: { perm: ['collection:monitor'], title: '수집 모니터' },
  },
  {
    path: '/expert/review',
    component: () => import('@/views/expert/ReviewWorkbenchView.vue'),
    meta: { perm: ['review:work'], title: '검수 워크벤치' },
  },
  {
    path: '/partner',
    component: () => import('@/views/partner/PartnerReportView.vue'),
    meta: { perm: ['partner:request', 'partner:admin'], title: '제휴 성과' },
  },
  {
    path: '/admin/users',
    component: () => import('@/views/admin/UserAdminView.vue'),
    meta: { perm: ['admin:users'], title: '사용자·역할' },
  },
  { path: '/admin/roles', component: () => import('@/views/admin/RoleAdminView.vue'), meta: { perm: ['admin:roles'], title: '권한 관리' } },
  {
    path: '/admin/settings',
    component: () => import('@/views/admin/SettingsAdminView.vue'),
    meta: { perm: ['admin:roles'], title: '운영 설정' },
  },
  { path: '/admin/audit', component: () => import('@/views/admin/AuditView.vue'), meta: { perm: ['audit:read'], title: '감사 로그' } },
  { path: '/forbidden', component: () => import('@/views/ForbiddenView.vue'), meta: { public: true, title: '접근 권한 없음' } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

export const router = createRouter({ history: createWebHistory(), routes, scrollBehavior: () => ({ top: 0 }) });

/** 역할 가드 (FR-003): 권한 없는 화면은 정보 노출 없이 차단 */
router.beforeEach(async (to) => {
  const auth = useAuth();
  if (!auth.ready) await auth.init();
  if (to.meta.public) return true;
  if (!auth.isLoggedIn) {
    auth.openLogin(to.fullPath);
    return to.fullPath === '/' ? true : '/';
  }
  if (to.meta.perm && !auth.can(...to.meta.perm)) return { path: '/forbidden', query: { from: to.fullPath } };
  return true;
});
router.afterEach((to) => {
  document.title = `${to.meta.title ?? '청년정책매칭'} · 청년정책매칭`;
});
