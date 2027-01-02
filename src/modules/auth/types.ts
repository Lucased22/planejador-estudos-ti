export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthCredentials {
  email: string;
  password: string;
  captchaToken?: string;
}

export type SignOutScope = 'local' | 'global';

export interface AccountRepository {
  requestPasswordReset(email: string, captchaToken?: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  /** Confirma a senha e exclui a conta conectada. */
  deleteAccount(credentials: AuthCredentials): Promise<void>;
}

export type SignUpRepositoryResult =
  | { status: 'authenticated'; user: AuthUser }
  | { status: 'confirmation_required'; email: string };

export type SignUpResult =
  | { status: 'authenticated'; user: AuthUser; profile: UserProfile }
  | { status: 'confirmation_required'; email: string };

export interface UserProfile {
  userId: string;
  timezone: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuthRepository {
  getCurrentUser(): Promise<AuthUser | null>;
  signUp(credentials: AuthCredentials): Promise<SignUpRepositoryResult>;
  signIn(credentials: AuthCredentials): Promise<AuthUser>;
  signOut(scope?: SignOutScope): Promise<void>;
  onAuthStateChange(callback: (user: AuthUser | null) => void): () => void;
}

export interface ProfileRepository {
  getByUserId(userId: string): Promise<UserProfile | null>;
  create(userId: string, timezone: string): Promise<UserProfile>;
  updateTimezone(userId: string, timezone: string, expectedVersion: number): Promise<UserProfile>;
}
