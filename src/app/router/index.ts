import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';
import LoginView from '@/modules/auth/views/LoginView.vue';
import ProfileView from '@/modules/auth/views/ProfileView.vue';
import { passwordRecoveryEnabled } from '@/modules/auth/services/auth-features';
import HomeView from '@/app/views/HomeView.vue';
import PlansView from '@/modules/plans/views/PlansView.vue';
import PlanFormView from '@/modules/plans/views/PlanFormView.vue';

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (to, from, saved) =>
    saved ?? (to.hash ? { el: to.hash } : to.path !== from.path ? { top: 0 } : undefined),
  routes: [
    {
      path: '/entrar',
      name: 'login',
      component: LoginView,
      meta: { requiresGuest: true },
    },
    ...(passwordRecoveryEnabled()
      ? [
          {
            path: '/recuperar-senha',
            name: 'forgot-password',
            component: () => import('@/modules/auth/views/ForgotPasswordView.vue'),
            meta: { requiresGuest: true },
          },
          {
            path: '/nova-senha',
            name: 'new-password',
            component: () => import('@/modules/auth/views/NewPasswordView.vue'),
          },
        ]
      : []),
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: { requiresAuth: true },
    },
    {
      path: '/painel',
      name: 'dashboard',
      component: () => import('@/modules/dashboard/views/DashboardView.vue'),
      meta: { requiresAuth: true },
    },
    { path: '/planos', name: 'plans', component: PlansView, meta: { requiresAuth: true } },
    {
      path: '/planos/novo',
      name: 'new-plan',
      component: () => import('@/modules/plans/views/NewPlanView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/novo/em-branco',
      name: 'new-blank-plan',
      component: PlanFormView,
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/novo/importar',
      name: 'import-plan-model',
      component: () => import('@/modules/plans/views/PlanModelView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/novo/modelo/:modelId',
      name: 'built-in-plan-model',
      component: () => import('@/modules/plans/views/PlanModelView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/:id/disciplinas',
      name: 'subjects',
      component: () => import('@/modules/subjects/views/SubjectsView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/:id/ciclo',
      name: 'cycle',
      component: () => import('@/modules/scheduling/views/CycleView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/:id/previsao',
      name: 'forecast',
      component: () => import('@/modules/scheduling/views/ForecastView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/:id/sessoes',
      name: 'sessions',
      component: () => import('@/modules/study-sessions/views/SessionsView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/:id/revisoes',
      name: 'reviews',
      component: () => import('@/modules/reviews/views/ReviewsView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/:id/historico',
      name: 'archived-plan',
      component: () => import('@/modules/plans/views/ArchivedPlanView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/planos/:id/editar',
      name: 'edit-plan',
      component: PlanFormView,
      meta: { requiresAuth: true },
    },
    {
      path: '/perfil/dados',
      name: 'export-restore',
      component: () => import('@/modules/plans/views/ExportRestoreView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/perfil',
      name: 'profile',
      component: ProfileView,
      meta: { requiresAuth: true },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
});

router.beforeEach(async (to) => {
  const authStore = useAuthStore();
  if (!authStore.initialized) {
    await authStore.initialize();
  }

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    return { name: 'login' };
  }

  if (to.meta.requiresGuest && authStore.isAuthenticated) {
    return { name: 'home' };
  }

  return true;
});

export default router;
