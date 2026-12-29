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
const signIn = vi.fn();
const signOut = vi.fn();
const updateTimezone = vi.fn();

vi.mock('@/infrastructure/supabase', () => ({
  getAuthService: () => ({
    getSessionWithProfile,
    onAuthStateChange,
    ensureProfile,
    signIn,
    signUp: vi.fn(),
    signOut,
    updateTimezone,
  }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('useAuthStore inicialização (RNF04)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    getSessionWithProfile.mockReset();
    onAuthStateChange.mockReset();
    ensureProfile.mockReset();
    signIn.mockReset();
    signOut.mockReset();
    updateTimezone.mockReset();
    onAuthStateChange.mockReturnValue(() => {});
    signOut.mockResolvedValue(undefined);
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

describe('useAuthStore respostas fora de ordem (RNF04, RNF07)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    getSessionWithProfile.mockReset();
    onAuthStateChange.mockReset();
    ensureProfile.mockReset();
    signIn.mockReset();
    signOut.mockReset();
    updateTimezone.mockReset();
    onAuthStateChange.mockReturnValue(() => {});
    signOut.mockResolvedValue(undefined);
  });

  it('descarta a inicialização lenta depois do logout', async () => {
    const pendingSession = deferred<{
      user: AuthUser;
      profile: UserProfile;
      profileError: null;
    }>();
    getSessionWithProfile.mockReturnValue(pendingSession.promise);

    const { useAuthStore } = await import('@/app/stores/useAuthStore');
    const store = useAuthStore();
    const initialization = store.initialize();

    await store.signOut();
    pendingSession.resolve({
      user: authenticatedUser,
      profile: loadedProfile,
      profileError: null,
    });
    await initialization;

    expect(store.user).toBeNull();
    expect(store.profile).toBeNull();
    expect(store.isAuthenticated).toBe(false);
  });

  it('descarta a atualização lenta de perfil depois do logout', async () => {
    getSessionWithProfile.mockResolvedValue({
      user: authenticatedUser,
      profile: loadedProfile,
      profileError: null,
    });
    const pendingUpdate = deferred<UserProfile>();
    updateTimezone.mockReturnValue(pendingUpdate.promise);

    const { useAuthStore } = await import('@/app/stores/useAuthStore');
    const store = useAuthStore();
    await store.initialize();

    const update = store.updateTimezone('America/Manaus');
    await store.signOut();
    pendingUpdate.resolve({
      ...loadedProfile,
      timezone: 'America/Manaus',
      version: 2,
    });
    await update;

    expect(store.user).toBeNull();
    expect(store.profile).toBeNull();
  });

  it('mantém o usuário B quando a inicialização do usuário A termina depois', async () => {
    const userB: AuthUser = { id: 'user-2', email: 'outra@exemplo.com' };
    const profileB: UserProfile = { ...loadedProfile, userId: 'user-2', timezone: 'America/Recife' };
    const pendingSession = deferred<{
      user: AuthUser;
      profile: UserProfile;
      profileError: null;
    }>();
    getSessionWithProfile.mockReturnValue(pendingSession.promise);
    signIn.mockResolvedValue({ user: userB, profile: profileB });

    const { useAuthStore } = await import('@/app/stores/useAuthStore');
    const store = useAuthStore();
    const initialization = store.initialize();

    await store.signIn({ email: 'outra@exemplo.com', password: 'segredo123' });
    pendingSession.resolve({
      user: authenticatedUser,
      profile: loadedProfile,
      profileError: null,
    });
    await initialization;

    expect(store.user).toEqual(userB);
    expect(store.profile).toEqual(profileB);
  });
});

describe('useAuthStore conflito de versão (RNF04, RNF06)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    getSessionWithProfile.mockReset();
    onAuthStateChange.mockReset();
    ensureProfile.mockReset();
    signIn.mockReset();
    signOut.mockReset();
    updateTimezone.mockReset();
    onAuthStateChange.mockReturnValue(() => {});
  });

  it('recarrega a versão nova e guarda o fuso remoto sem perder a sessão', async () => {
    const { VersionConflictError } = await import('@/modules/auth/services/auth-service');
    getSessionWithProfile.mockResolvedValue({
      user: authenticatedUser,
      profile: loadedProfile,
      profileError: null,
    });
    updateTimezone.mockRejectedValue(new VersionConflictError());
    ensureProfile.mockResolvedValue({
      ...loadedProfile,
      timezone: 'America/Recife',
      version: 2,
    });

    const { useAuthStore } = await import('@/app/stores/useAuthStore');
    const store = useAuthStore();
    await store.initialize();

    await expect(store.updateTimezone('America/Manaus')).rejects.toBeInstanceOf(VersionConflictError);

    expect(store.profile?.timezone).toBe('America/Recife');
    expect(store.profile?.version).toBe(2);
    expect(store.conflictRemoteTimezone).toBe('America/Recife');
    expect(store.user).toEqual(authenticatedUser);
  });
});


