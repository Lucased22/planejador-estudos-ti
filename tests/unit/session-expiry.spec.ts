import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import App from '@/App.vue';
import LoginView from '@/modules/auth/views/LoginView.vue';
import ProfileView from '@/modules/auth/views/ProfileView.vue';
import HomeView from '@/app/views/HomeView.vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import type { AuthUser, UserProfile } from '@/modules/auth/types';

const authenticatedUser: AuthUser = { id: 'user-1', email: 'estudante@exemplo.com' };
const loadedProfile: UserProfile = {
  userId: 'user-1',
  timezone: 'America/Sao_Paulo',
  version: 1,
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};

const getSessionWithProfile = vi.fn();
const onAuthStateChange = vi.fn();

vi.mock('@/infrastructure/supabase', () => ({
  getPlanService: () => ({ list: async () => [] }),
  getAuthService: () => ({
    getSessionWithProfile,
    onAuthStateChange,
    ensureProfile: vi.fn(),
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    updateTimezone: vi.fn(),
  }),
}));

describe('expiração de sessão na página de perfil (RF01, RNF07)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    getSessionWithProfile.mockReset();
    onAuthStateChange.mockReset();
    getSessionWithProfile.mockResolvedValue({
      user: authenticatedUser,
      profile: loadedProfile,
      profileError: null,
    });
    onAuthStateChange.mockReturnValue(() => {});
  });

  it('limpa o estado privado e redireciona ao login quando a sessão termina', async () => {
    let notifyAuthChange: ((user: AuthUser | null) => void) | undefined;
    onAuthStateChange.mockImplementation((callback: (user: AuthUser | null) => void) => {
      notifyAuthChange = callback;
      return () => {};
    });

    const pinia = createPinia();
    setActivePinia(pinia);

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/entrar', name: 'login', component: LoginView, meta: { requiresGuest: true } },
        { path: '/:rest(.*)*', component: { template: '<div />' } },
        { path: '/planos/:rest(.*)*', component: { template: '<div />' } },
        { path: '/', name: 'home', component: HomeView, meta: { requiresAuth: true } },
        { path: '/perfil', name: 'profile', component: ProfileView, meta: { requiresAuth: true } },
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
      return true;
    });

    await router.push('/perfil');
    await router.isReady();

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Perfil');
    expect(useAuthStore().isAuthenticated).toBe(true);

    notifyAuthChange?.(null);
    await flushPromises();

    const store = useAuthStore();
    expect(store.user).toBeNull();
    expect(store.profile).toBeNull();
    expect(store.isAuthenticated).toBe(false);
    expect(router.currentRoute.value.name).toBe('login');
    expect(wrapper.text()).toContain('Entrar na conta');
    expect(wrapper.text()).not.toContain('Fuso horário');
  });
});
