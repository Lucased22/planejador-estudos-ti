import { createAuthService, type AuthService } from '@/modules/auth/services/auth-service';
import { getSupabaseClient } from './client';
import { createSupabaseAuthRepository } from './auth-repository';
import { createSupabaseProfileRepository } from './profile-repository';

let cachedAuthService: AuthService | null = null;

export function getAuthService(): AuthService {
  if (!cachedAuthService) {
    const client = getSupabaseClient();
    cachedAuthService = createAuthService(
      createSupabaseAuthRepository(client),
      createSupabaseProfileRepository(client),
    );
  }
  return cachedAuthService;
}
