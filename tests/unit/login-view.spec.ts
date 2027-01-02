import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import LoginView from '@/modules/auth/views/LoginView.vue';

const signUp = vi.fn();
const signIn = vi.fn();

vi.mock('@/app/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    loading: false,
    signIn,
    signUp,
  }),
}));

async function mountLogin() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/entrar', name: 'login', component: LoginView },
      { path: '/', name: 'home', component: { template: '<div>inicio</div>' } },
    ],
  });
  await router.push('/entrar');
  await router.isReady();

  const wrapper = mount(LoginView, {
    global: {
      plugins: [router],
    },
  });

  return { wrapper, router };
}

describe('LoginView cadastro (RF01)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    signUp.mockReset();
    signIn.mockReset();
  });

  it('orienta a confirmar o e-mail e permanece no login quando o cadastro fica pendente', async () => {
    signUp.mockResolvedValue({
      status: 'confirmation_required',
      email: 'estudante@exemplo.com',
    });

    const { wrapper, router } = await mountLogin();
    await wrapper.get('button.button--secondary').trigger('click');
    await wrapper.get('#campo-email').setValue('estudante@exemplo.com');
    await wrapper.get('#campo-senha').setValue('segredo123');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toContain('Confira seu e-mail');
    expect(router.currentRoute.value.name).toBe('login');
  });

  it('entra na aplicação quando o cadastro já inicia a sessão', async () => {
    signUp.mockResolvedValue({
      status: 'authenticated',
      user: { id: 'user-1', email: 'estudante@exemplo.com' },
      profile: {
        userId: 'user-1',
        timezone: 'America/Sao_Paulo',
        version: 1,
        createdAt: '2026-12-22T00:00:00.000Z',
        updatedAt: '2026-12-22T00:00:00.000Z',
      },
    });

    const { wrapper, router } = await mountLogin();
    await wrapper.get('button.button--secondary').trigger('click');
    await wrapper.get('#campo-email').setValue('estudante@exemplo.com');
    await wrapper.get('#campo-senha').setValue('segredo123');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.name).toBe('home');
  });
});
