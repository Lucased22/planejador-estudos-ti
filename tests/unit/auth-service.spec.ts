import { describe, expect, it } from 'vitest';
import { createAuthService, VersionConflictError } from '@/modules/auth/services/auth-service';
import type {
  AuthCredentials,
  AuthRepository,
  AuthUser,
  ProfileRepository,
  SignUpResult,
  UserProfile,
} from '@/modules/auth/types';

function createFakeAuthRepository(
  initialUser: AuthUser | null = null,
  options: { signUpRequiresConfirmation?: boolean } = {},
): AuthRepository {
  let currentUser = initialUser;
  return {
    async getCurrentUser() {
      return currentUser;
    },
    async signUp(credentials: AuthCredentials) {
      if (options.signUpRequiresConfirmation) {
        return { status: 'confirmation_required', email: credentials.email };
      }
      currentUser = { id: 'user-1', email: credentials.email };
      return { status: 'authenticated', user: currentUser };
    },
    async signIn(credentials: AuthCredentials) {
      currentUser = { id: 'user-1', email: credentials.email };
      return currentUser;
    },
    async signOut() {
      currentUser = null;
    },
    onAuthStateChange() {
      return () => {};
    },
  };
}

function createFakeProfileRepository(initialProfiles: UserProfile[] = []): ProfileRepository {
  const store = new Map<string, UserProfile>();
  for (const profile of initialProfiles) {
    store.set(profile.userId, { ...profile });
  }

  return {
    async getByUserId(userId: string) {
      const found = store.get(userId);
      return found ? { ...found } : null;
    },
    async create(userId: string, timezone: string) {
      const now = new Date().toISOString();
      const created: UserProfile = {
        userId,
        timezone,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      store.set(userId, created);
      return { ...created };
    },
    async updateTimezone(userId: string, timezone: string, expectedVersion: number) {
      const existing = store.get(userId);
      if (!existing || existing.version !== expectedVersion) {
        throw new VersionConflictError();
      }
      const updated: UserProfile = {
        ...existing,
        timezone,
        version: existing.version + 1,
        updatedAt: new Date().toISOString(),
      };
      store.set(userId, updated);
      return { ...updated };
    },
  };
}

function expectAuthenticatedSignUp(result: SignUpResult) {
  expect(result.status).toBe('authenticated');
  if (result.status !== 'authenticated') {
    throw new Error('O cadastro deveria iniciar a sessão.');
  }
  return result;
}

describe('authService (RNF06, RNF07)', () => {
  it('preenche o fuso horário com o do navegador no primeiro acesso', async () => {
    const authRepo = createFakeAuthRepository();
    const profileRepo = createFakeProfileRepository();
    const service = createAuthService(authRepo, profileRepo, () => 'America/Manaus');

    const { user, profile } = expectAuthenticatedSignUp(
      await service.signUp({
        email: 'estudante@exemplo.com',
        password: 'segredo123',
      }),
    );

    expect(user.email).toBe('estudante@exemplo.com');
    expect(profile.userId).toBe(user.id);
    expect(profile.timezone).toBe('America/Manaus');
    expect(profile.version).toBe(1);
  });

  it('não cria perfil quando o cadastro exige confirmação de e-mail', async () => {
    const authRepo = createFakeAuthRepository(null, { signUpRequiresConfirmation: true });
    const profileRepo = createFakeProfileRepository();
    const service = createAuthService(authRepo, profileRepo, () => 'America/Manaus');

    const result = await service.signUp({
      email: 'estudante@exemplo.com',
      password: 'segredo123',
    });

    expect(result).toEqual({
      status: 'confirmation_required',
      email: 'estudante@exemplo.com',
    });
    expect(await profileRepo.getByUserId('user-1')).toBeNull();
  });

  it('cria o perfil no primeiro acesso autenticado após a confirmação', async () => {
    const authRepo = createFakeAuthRepository(null, { signUpRequiresConfirmation: true });
    const profileRepo = createFakeProfileRepository();
    const service = createAuthService(authRepo, profileRepo, () => 'America/Fortaleza');

    await service.signUp({
      email: 'estudante@exemplo.com',
      password: 'segredo123',
    });
    expect(await profileRepo.getByUserId('user-1')).toBeNull();

    const { user, profile } = await service.signIn({
      email: 'estudante@exemplo.com',
      password: 'segredo123',
    });

    expect(user.id).toBe('user-1');
    expect(profile.timezone).toBe('America/Fortaleza');
    expect(await profileRepo.getByUserId('user-1')).not.toBeNull();
  });

  it('mantém o fuso já salvo ao entrar novamente', async () => {
    const authRepo = createFakeAuthRepository();
    const profileRepo = createFakeProfileRepository([
      {
        userId: 'user-1',
        timezone: 'America/Recife',
        version: 2,
        createdAt: '2026-12-22T00:00:00.000Z',
        updatedAt: '2026-12-22T00:00:00.000Z',
      },
    ]);
    const service = createAuthService(authRepo, profileRepo, () => 'America/Manaus');

    const { profile } = await service.signIn({
      email: 'estudante@exemplo.com',
      password: 'segredo123',
    });

    expect(profile.timezone).toBe('America/Recife');
    expect(profile.version).toBe(2);
  });

  it('permite editar o fuso horário no perfil e incrementa a versão', async () => {
    const authRepo = createFakeAuthRepository();
    const profileRepo = createFakeProfileRepository();
    const service = createAuthService(authRepo, profileRepo, () => 'America/Sao_Paulo');

    const { user, profile } = expectAuthenticatedSignUp(
      await service.signUp({
        email: 'estudante@exemplo.com',
        password: 'segredo123',
      }),
    );

    const updated = await service.updateTimezone(user.id, 'America/Cuiaba', profile.version);
    expect(updated.timezone).toBe('America/Cuiaba');
    expect(updated.version).toBe(2);
  });

  it('recusa fuso horário inválido', async () => {
    const service = createAuthService(createFakeAuthRepository(), createFakeProfileRepository());

    await expect(service.updateTimezone('user-1', 'Fuso/Invalido', 1)).rejects.toThrow(
      'Selecione um fuso horário válido.',
    );
  });

  it('mantém o usuário autenticado quando o perfil falha ao restaurar a sessão', async () => {
    const authRepo = createFakeAuthRepository({
      id: 'user-1',
      email: 'estudante@exemplo.com',
    });
    const profileRepo = createFakeProfileRepository();
    profileRepo.getByUserId = async () => {
      throw new Error('Não foi possível carregar o perfil do usuário.');
    };
    const service = createAuthService(authRepo, profileRepo);

    const session = await service.getSessionWithProfile();

    expect(session.user?.id).toBe('user-1');
    expect(session.profile).toBeNull();
    expect(session.profileError).toBe('Não foi possível carregar o perfil do usuário.');
  });

  it('sinaliza conflito de versão ao salvar com versão desatualizada', async () => {
    const profileRepo = createFakeProfileRepository([
      {
        userId: 'user-1',
        timezone: 'America/Sao_Paulo',
        version: 3,
        createdAt: '2026-12-22T00:00:00.000Z',
        updatedAt: '2026-12-22T00:00:00.000Z',
      },
    ]);
    const service = createAuthService(createFakeAuthRepository(), profileRepo);

    await expect(service.updateTimezone('user-1', 'America/Manaus', 2)).rejects.toBeInstanceOf(
      VersionConflictError,
    );
  });
});
