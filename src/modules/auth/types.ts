export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthCredentials {
  email: string;
  password: string;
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
  signOut(): Promise<void>;
  onAuthStateChange(callback: (user: AuthUser | null) => void): () => void;
}

export interface ProfileRepository {
  getByUserId(userId: string): Promise<UserProfile | null>;
  create(userId: string, timezone: string): Promise<UserProfile>;
  updateTimezone(userId: string, timezone: string, expectedVersion: number): Promise<UserProfile>;
}
