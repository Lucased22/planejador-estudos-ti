import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createSupabaseAccountRepository,
  createSupabaseAuthRepository,
} from '@/infrastructure/supabase/auth-repository';
import { createAccountService } from '@/modules/auth/services/account-service';
import AccountSecurityCard from '@/modules/auth/components/AccountSecurityCard.vue';
import DeleteAccountCard from '@/modules/auth/components/DeleteAccountCard.vue';
import LoginView from '@/modules/auth/views/LoginView.vue';
import NewPasswordView from '@/modules/auth/views/NewPasswordView.vue';

const store = vi.hoisted(() => ({
  loading: false,
  isAuthenticated: true,
  user: { email: 'a@exemplo.com' },
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
}));
const account = vi.hoisted(() => ({ updatePassword: vi.fn(), deleteAccount: vi.fn() }));
vi.mock('@/app/stores/useAuthStore', () => ({ useAuthStore: () => store }));
vi.mock('@/infrastructure/supabase', () => ({ getAccountService: () => account, getExportService: () => ({ exportData: async () => '{}' }) }));

const client = (auth: object) => ({ auth }) as unknown as SupabaseClient;

async function show(component: object) {
  const blank = { template: '<div />' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: blank },
      { path: '/entrar', name: 'login', component: blank },
      { path: '/:rest(.*)*', component: blank },
    ],
  });
  await router.push('/perfil');
  return { router, wrapper: mount(component, { global: { plugins: [router] } }) };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  store.isAuthenticated = true;
  delete window.turnstile;
});

describe('segurança da conta (RF01)', () => {
  it('exige 10 caracteres no cadastro e aceita senha antiga no login', async () => {
    const { wrapper } = await show(LoginView);
    await wrapper.get('#campo-email').setValue('a@exemplo.com');
    await wrapper.get('#campo-senha').setValue('abc123');
    await wrapper.get('form').trigger('submit');
    expect(store.signIn).toHaveBeenCalledOnce();

    await wrapper.get('button.button--secondary').trigger('click');
    await wrapper.get('#campo-senha').setValue('123456789');
    await wrapper.get('form').trigger('submit');
    expect(store.signUp).not.toHaveBeenCalled();
    expect(wrapper.get('[role="alert"]').text()).toContain('10 caracteres');
  });

  it('só oferece recuperação quando habilitada', async () => {
    vi.stubEnv('VITE_PASSWORD_RECOVERY', '');
    expect((await show(LoginView)).wrapper.text()).not.toContain('Esqueci minha senha');
    vi.stubEnv('VITE_PASSWORD_RECOVERY', 'true');
    expect((await show(LoginView)).wrapper.text()).toContain('Esqueci minha senha');
  });

  it('envia o token do CAPTCHA e pede outro a cada tentativa', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'chave');
    let solve: (token: string) => void = () => {};
    const reset = vi.fn();
    window.turnstile = {
      render: (_, options) => ((solve = options.callback as typeof solve), 'w'),
      reset,
      remove: vi.fn(),
    };
    store.signIn.mockRejectedValueOnce(new Error('E-mail ou senha inválidos.'));
    const { wrapper } = await show(LoginView);
    await flushPromises();
    await wrapper.get('#campo-email').setValue('a@exemplo.com');
    await wrapper.get('#campo-senha').setValue('segredo123');
    await wrapper.get('form').trigger('submit');
    expect(store.signIn).not.toHaveBeenCalled();
    solve('tok');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(store.signIn).toHaveBeenCalledWith({ email: 'a@exemplo.com', password: 'segredo123', captchaToken: 'tok' });
    expect(reset).toHaveBeenCalledWith('w');
  });

  it('não revela se o e-mail já tem conta', async () => {
    const signUp = vi.fn().mockResolvedValue({ data: {}, error: { message: 'User already registered', code: 'user_already_exists' } });
    await expect(
      createSupabaseAuthRepository(client({ signUp })).signUp({ email: 'a@exemplo.com', password: 'segredo123' }),
    ).resolves.toEqual({ status: 'confirmation_required', email: 'a@exemplo.com' });

    const resetPasswordForEmail = vi.fn().mockResolvedValue({ error: { message: 'x', code: 'over_email_send_rate_limit', status: 429 } });
    await expect(createSupabaseAccountRepository(client({ resetPasswordForEmail })).requestPasswordReset('a@exemplo.com')).resolves.toBeUndefined();
  });

  it('valida a nova senha antes de gravar', async () => {
    const repository = { requestPasswordReset: vi.fn(), updatePassword: vi.fn(), deleteAccount: vi.fn() };
    const service = createAccountService(repository);
    await expect(service.updatePassword('curta', 'curta')).rejects.toThrow('10 caracteres');
    await expect(service.updatePassword('senha-longa-1', 'senha-longa-2')).rejects.toThrow('não conferem');
    await expect(service.requestPasswordReset('invalido')).rejects.toThrow('e-mail válido');
    expect(repository.updatePassword).not.toHaveBeenCalled();
    await service.updatePassword('senha-longa-1', 'senha-longa-1');
    expect(repository.updatePassword).toHaveBeenCalledWith('senha-longa-1');
  });

  it('troca a senha ou orienta sobre link expirado', async () => {
    const { wrapper } = await show(NewPasswordView);
    await wrapper.get('#campo-nova-senha').setValue('senha-longa-1');
    await wrapper.get('#campo-confirmar-senha').setValue('senha-longa-1');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(account.updatePassword).toHaveBeenCalledWith('senha-longa-1', 'senha-longa-1');
    expect(wrapper.text()).toContain('Senha alterada');
    store.isAuthenticated = false;
    expect((await show(NewPasswordView)).wrapper.text()).toContain('expirou');
  });

  it('exige senha e confirmação para excluir a conta (RN31)', async () => {
    const repository = { requestPasswordReset: vi.fn(), updatePassword: vi.fn(), deleteAccount: vi.fn() };
    const service = createAccountService(repository);
    const credentials = { email: 'a@exemplo.com', password: 'segredo123' };
    await expect(service.deleteAccount(credentials, 'excluir')).rejects.toThrow('EXCLUIR');
    await expect(service.deleteAccount({ ...credentials, password: '' }, 'EXCLUIR')).rejects.toThrow('senha');
    expect(repository.deleteAccount).not.toHaveBeenCalled();

    store.signOut.mockResolvedValue(undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { wrapper, router } = await show(DeleteAccountCard);
    await wrapper.get('button').trigger('click');
    await wrapper.get('form button').trigger('click');
    await flushPromises();
    expect(click).toHaveBeenCalledOnce();
    const submit = () => wrapper.get('button[type="submit"]');
    await wrapper.get('#campo-senha-exclusao').setValue('segredo123');
    expect(submit().attributes('disabled')).toBeDefined();
    await wrapper.get('#campo-confirma-exclusao').setValue('EXCLUIR');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(account.deleteAccount).toHaveBeenCalledWith(expect.objectContaining(credentials), 'EXCLUIR');
    expect(router.currentRoute.value.name).toBe('login');
  });

  it('sai de todos os dispositivos após confirmação', async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    await createSupabaseAuthRepository(client({ signOut })).signOut('global');
    expect(signOut).toHaveBeenCalledWith({ scope: 'global' });

    const { wrapper, router } = await show(AccountSecurityCard);
    await wrapper.get('button').trigger('click');
    expect(store.signOut).not.toHaveBeenCalled();
    await wrapper.get('button.button--primary').trigger('click');
    await flushPromises();
    expect(store.signOut).toHaveBeenCalledWith('global');
    expect(router.currentRoute.value.name).toBe('login');
  });
});
