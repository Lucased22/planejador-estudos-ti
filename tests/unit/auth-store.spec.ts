import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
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
const ensureProfile = vi.fn();

vi.mock('@/infrastructure/supabase', () => ({
  getAuthService: () => ({
    getSessionWithProfile,
    onAuthStateChange,
    ensureProfile,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    updateTimezone: vi.fn(),
  }),
}));

describe('useAuthStore inicialização (RNF04)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    getSessionWithProfile.mockReset();
    onAuthStateChange.mockReset();
    ensureProfile.mockReset();
    onAuthStateChange.mockReturnValue(() => {});
  });

  it('mantém a sessão, registra a observação uma vez e recupera o perfil ao tentar novamente', async () => {
    getSessionWithProfile
      .mockResolvedValueOnce({
        user: authenticatedUser,
        profile: null,
        profileError: 'Não foi possível carregar o perfil do usuário.',
      })
      .mockResolvedValueOnce({
        user: authenticatedUser,
        profile: loadedProfile,
        profileError: null,
      });

    const { useAuthStore } = await import('@/app/stores/useAuthStore');
    const store = useAuthStore();

    await store.initialize();

    expect(store.user).toEqual(authenticatedUser);
    expect(store.profile).toBeNull();
    expect(store.profileError).toBe('Não foi possível carregar o perfil do usuário.');
    expect(store.isAuthenticated).toBe(true);
    expect(onAuthStateChange).toHaveBeenCalledTimes(1);

    await store.initialize();
    expect(getSessionWithProfile).toHaveBeenCalledTimes(1);

    await store.retryInitialize();

    expect(store.profile).toEqual(loadedProfile);
    expect(store.profileError).toBeNull();
    expect(onAuthStateChange).toHaveBeenCalledTimes(1);
    expect(getSessionWithProfile).toHaveBeenCalledTimes(2);
  });

  it('permite nova tentativa quando a leitura da sessão falha', async () => {
    getSessionWithProfile
      .mockRejectedValueOnce(new Error('Erro ao carregar a sessão.'))
      .mockResolvedValueOnce({
        user: authenticatedUser,
        profile: loadedProfile,
        profileError: null,
      });

    const { useAuthStore } = await import('@/app/stores/useAuthStore');
    const store = useAuthStore();

    await store.initialize();

    expect(store.user).toBeNull();
    expect(store.errorMessage).toBe('Erro ao carregar a sessão.');
    expect(onAuthStateChange).toHaveBeenCalledTimes(1);

    await store.retryInitialize();

    expect(store.user).toEqual(authenticatedUser);
    expect(store.profile).toEqual(loadedProfile);
    expect(store.errorMessage).toBeNull();
    expect(onAuthStateChange).toHaveBeenCalledTimes(1);
  });
});
