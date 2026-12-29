import type {
  AuthCredentials,
  AuthRepository,
  AuthUser,
  ProfileRepository,
  SignUpResult,
  UserProfile,
} from '../types';
import { detectBrowserTimezone, isValidTimezone } from './timezone';

export class VersionConflictError extends Error {
  constructor(message = 'Este perfil foi alterado em outro dispositivo. Os dados foram recarregados.') {
    super(message);
    this.name = 'VersionConflictError';
  }
}

export interface AuthService {
  getSessionWithProfile(): Promise<{
    user: AuthUser | null;
    profile: UserProfile | null;
    profileError: string | null;
  }>;
  signUp(credentials: AuthCredentials): Promise<SignUpResult>;
  signIn(credentials: AuthCredentials): Promise<{ user: AuthUser; profile: UserProfile }>;
  signOut(): Promise<void>;
  ensureProfile(userId: string): Promise<UserProfile>;
  updateTimezone(userId: string, timezone: string, expectedVersion: number): Promise<UserProfile>;
  onAuthStateChange(callback: (user: AuthUser | null) => void): () => void;
}

export function createAuthService(
  authRepository: AuthRepository,
  profileRepository: ProfileRepository,
  detectTimezone: () => string = detectBrowserTimezone,
): AuthService {
  async function ensureProfile(userId: string): Promise<UserProfile> {
    const existing = await profileRepository.getByUserId(userId);
    if (existing) {
      return existing;
    }

    const browserTimezone = detectTimezone();
    return profileRepository.create(userId, browserTimezone);
  }

  return {
    async getSessionWithProfile() {
      const user = await authRepository.getCurrentUser();
      if (!user) {
        return { user: null, profile: null, profileError: null };
      }

      try {
        const profile = await ensureProfile(user.id);
        return { user, profile, profileError: null };
      } catch (err) {
        return {
          user,
          profile: null,
          profileError:
            err instanceof Error ? err.message : 'Não foi possível carregar o perfil do usuário.',
        };
      }
    },

    async signUp(credentials: AuthCredentials) {
      const result = await authRepository.signUp(credentials);
      if (result.status === 'confirmation_required') {
        return result;
      }

      const profile = await ensureProfile(result.user.id);
      return { status: 'authenticated', user: result.user, profile };
    },

    async signIn(credentials: AuthCredentials) {
      const user = await authRepository.signIn(credentials);
      const profile = await ensureProfile(user.id);
      return { user, profile };
    },

    async signOut() {
      await authRepository.signOut();
    },

    ensureProfile,

    async updateTimezone(userId: string, timezone: string, expectedVersion: number) {
      const normalized = timezone.trim();
      if (!isValidTimezone(normalized)) {
        throw new Error('Selecione um fuso horário válido.');
      }

      return profileRepository.updateTimezone(userId, normalized, expectedVersion);
    },

    onAuthStateChange(callback: (user: AuthUser | null) => void) {
      return authRepository.onAuthStateChange(callback);
    },
  };
}
