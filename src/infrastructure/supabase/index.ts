import { createAuthService, type AuthService } from '@/modules/auth/services/auth-service';
import { createPlanService, type PlanService } from '@/modules/plans/services/plan-service';
import { createSupabasePlanRepository } from './plan-repository';
import { getSupabaseClient } from './client';
import { createSupabaseAuthRepository } from './auth-repository';
import { createSupabaseProfileRepository } from './profile-repository';

let cachedAuthService: AuthService | null = null;
let cachedPlanService: PlanService | null = null;

export function getPlanService(): PlanService {
  cachedPlanService ??= createPlanService(createSupabasePlanRepository(getSupabaseClient()));
  return cachedPlanService;
}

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
