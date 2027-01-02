import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import App from '@/App.vue';
import LoginView from '@/modules/auth/views/LoginView.vue';
import ProfileView from '@/modules/auth/views/ProfileView.vue';
import HomeView from '@/app/views/HomeView.vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { VersionConflictError } from '@/modules/auth/services/auth-service';
import type { AuthUser, UserProfile } from '@/modules/auth/types';

const user: AuthUser = { id: 'user-1', email: 'estudante@exemplo.com' };
const profile: UserProfile = {
  userId: 'user-1',
  timezone: 'America/Sao_Paulo',
  version: 1,
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};

const service = vi.hoisted(() => ({
  getSessionWithProfile: vi.fn(),
  onAuthStateChange: vi.fn(),
  ensureProfile: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  updateTimezone: vi.fn(),
}));

vi.mock('@/infrastructure/supabase', () => ({
  getAuthService: () => service,
  getPlanService: () => ({ list: async () => [] }),
}));

async function mountApp(path: string) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/entrar', name: 'login', component: LoginView },
      { path: '/:rest(.*)*', component: { template: '<div />' } },
      { path: '/planos/:rest(.*)*', component: { template: '<div />' } },
      { path: '/', name: 'home', component: HomeView, meta: { requiresAuth: true } },
      { path: '/perfil', name: 'profile', component: ProfileView, meta: { requiresAuth: true } },
    ],
  });
  await useAuthStore().initialize();
  await router.push(path);
  await router.isReady();
  const wrapper = mount(App, { global: { plugins: [pinia, router] } });
  await flushPromises();
  return { wrapper, router };
}

async function click(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(label));
  if (!button) {
    throw new Error(`Botão "${label}" não encontrado.`);
  }
  await button.trigger('click');
  await flushPromises();
}

async function submitCredentials(wrapper: VueWrapper) {
  await wrapper.get('#campo-email').setValue(user.email);
  await wrapper.get('#campo-senha').setValue('segredo123');
  await wrapper.get('form').trigger('submit');
  await flushPromises();
}

function alerts(wrapper: VueWrapper) {
  return wrapper.findAll('[role="alert"]').map((alert) => alert.text());
}

describe('avisos de erro de conta e perfil (RNF04)', () => {
  beforeEach(() => {
    Object.values(service).forEach((mock) => mock.mockReset());
    service.onAuthStateChange.mockReturnValue(() => {});
    service.getSessionWithProfile.mockResolvedValue({ user, profile, profileError: null });
  });

  function startSignedOut() {
    service.getSessionWithProfile.mockResolvedValue({
      user: null,
      profile: null,
      profileError: null,
    });
  }

  it('mostra um único aviso quando o login falha e repete o login', async () => {
    startSignedOut();
    service.signIn
      .mockRejectedValueOnce(new Error('E-mail ou senha inválidos.'))
      .mockResolvedValueOnce({ user, profile });
    const { wrapper, router } = await mountApp('/entrar');

    await submitCredentials(wrapper);
    expect(alerts(wrapper)).toEqual([expect.stringContaining('E-mail ou senha inválidos.')]);

    await click(wrapper, 'Tentar novamente');
    expect(service.signIn).toHaveBeenCalledTimes(2);
    expect(router.currentRoute.value.name).toBe('home');
  });

  it('mostra um único aviso quando o cadastro falha', async () => {
    startSignedOut();
    service.signUp.mockRejectedValue(new Error('Já existe uma conta cadastrada com este e-mail.'));
    const { wrapper } = await mountApp('/entrar');

    await click(wrapper, 'Não tem conta?');
    await submitCredentials(wrapper);
    expect(alerts(wrapper)).toEqual([expect.stringContaining('Já existe uma conta')]);
  });

  it('mostra um único aviso quando sair falha e repete a saída', async () => {
    service.signOut
      .mockRejectedValueOnce(new Error('Não foi possível sair da conta.'))
      .mockResolvedValueOnce(undefined);
    const { wrapper, router } = await mountApp('/');

    await click(wrapper, 'Sair');
    expect(alerts(wrapper)).toEqual([expect.stringContaining('Não foi possível sair da conta.')]);

    await click(wrapper, 'Tentar novamente');
    expect(service.signOut).toHaveBeenCalledTimes(2);
    expect(router.currentRoute.value.name).toBe('login');
  });

  it('mostra um único aviso quando salvar o fuso falha e repete a gravação', async () => {
    service.updateTimezone
      .mockRejectedValueOnce(new Error('Não foi possível salvar o fuso horário.'))
      .mockResolvedValueOnce({ ...profile, timezone: 'America/Manaus', version: 2 });
    const { wrapper } = await mountApp('/perfil');

    await wrapper.get('#campo-fuso').setValue('America/Manaus');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(alerts(wrapper)).toEqual([
      expect.stringContaining('Não foi possível salvar o fuso horário.'),
    ]);

    await click(wrapper, 'Tentar novamente');
    expect(service.updateTimezone).toHaveBeenLastCalledWith('user-1', 'America/Manaus', 1);
    expect(service.updateTimezone).toHaveBeenCalledTimes(2);
    expect(alerts(wrapper)).toEqual([]);
  });

  it('mostra um único aviso em conflito de versão do fuso', async () => {
    service.updateTimezone.mockRejectedValue(new VersionConflictError());
    service.ensureProfile.mockResolvedValue({ ...profile, timezone: 'America/Recife', version: 2 });
    const { wrapper } = await mountApp('/perfil');

    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(alerts(wrapper)).toEqual([expect.stringContaining('America/Recife')]);
  });

  it('mantém o aviso com nova tentativa quando a sessão não carrega', async () => {
    service.getSessionWithProfile.mockRejectedValueOnce(new Error('Erro ao carregar a sessão.'));
    const { wrapper } = await mountApp('/entrar');
    expect(alerts(wrapper)).toEqual([expect.stringContaining('Erro ao carregar a sessão.')]);

    await click(wrapper, 'Tentar novamente');
    expect(alerts(wrapper)).toEqual([]);
    expect(useAuthStore().isAuthenticated).toBe(true);
  });
});
