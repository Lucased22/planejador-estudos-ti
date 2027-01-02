import { createAuthService, type AuthService } from '@/modules/auth/services/auth-service';
import { createPlanService, type PlanService } from '@/modules/plans/services/plan-service';
import { createSupabasePlanRepository } from './plan-repository';
import {
  createSubjectService,
  type SubjectService,
} from '@/modules/subjects/services/subject-service';
import { createSupabaseSubjectRepository } from './subject-repository';
import {
  createSchedulingService,
  type SchedulingService,
} from '@/modules/scheduling/services/scheduling-service';
import { createSupabaseSchedulingRepository } from './scheduling-repository';
import {
  createSessionService,
  type SessionService,
} from '@/modules/study-sessions/services/session-service';
import { createSupabaseSessionRepository } from './session-repository';
import {
  createTimerService,
  type TimerService,
} from '@/modules/study-sessions/services/timer-service';
import { createSupabaseTimerRepository } from './timer-repository';
import {
  createReviewService,
  type ReviewService,
} from '@/modules/reviews/services/review-service';
import { createSupabaseReviewRepository } from './review-repository';
import {
  createDashboardService,
  type DashboardService,
} from '@/modules/dashboard/services/dashboard-service';
import {
  createArchivedPlanService,
  type ArchivedPlanService,
} from '@/modules/plans/services/archived-plan-service';
import {
  createExportService,
  type ExportService,
} from '@/modules/plans/services/export-service';
import { createSupabaseExportRepository } from './export-repository';
import { getSupabaseClient } from './client';
import { createSupabaseAccountRepository, createSupabaseAuthRepository } from './auth-repository';
import { createAccountService, type AccountService } from '@/modules/auth/services/account-service';
import { createSupabaseProfileRepository } from './profile-repository';

let cachedAuthService: AuthService | null = null;
let cachedPlanService: PlanService | null = null;
let cachedSubjectService: SubjectService | null = null;

export function getSubjectService(): SubjectService {
  cachedSubjectService ??= createSubjectService(
    createSupabaseSubjectRepository(getSupabaseClient()),
  );
  return cachedSubjectService;
}

let cachedSchedulingService: SchedulingService | null = null;

export function getSchedulingService(): SchedulingService {
  cachedSchedulingService ??= createSchedulingService(
    createSupabaseSchedulingRepository(getSupabaseClient()),
    getSubjectService(),
  );
  return cachedSchedulingService;
}

let cachedSessionService: SessionService | null = null;

export function getSessionService(): SessionService {
  cachedSessionService ??= createSessionService(
    createSupabaseSessionRepository(getSupabaseClient()),
    getSchedulingService(),
  );
  return cachedSessionService;
}

let cachedTimerService: TimerService | null = null;

export function getTimerService(): TimerService {
  cachedTimerService ??= createTimerService(
    createSupabaseTimerRepository(getSupabaseClient()),
    getSchedulingService(),
    getSubjectService(),
  );
  return cachedTimerService;
}

let cachedReviewService: ReviewService | null = null;

export function getReviewService(): ReviewService {
  cachedReviewService ??= createReviewService(
    createSupabaseReviewRepository(getSupabaseClient()),
    getSchedulingService(),
  );
  return cachedReviewService;
}

let cachedDashboardService: DashboardService | null = null;

export function getDashboardService(): DashboardService {
  cachedDashboardService ??= createDashboardService({
    plans: getPlanService(),
    subjects: getSubjectService(),
    sessions: getSessionService(),
    reviews: getReviewService(),
    schedule: getSchedulingService(),
  });
  return cachedDashboardService;
}

let cachedArchivedPlanService: ArchivedPlanService | null = null;

export function getArchivedPlanService(): ArchivedPlanService {
  cachedArchivedPlanService ??= createArchivedPlanService({
    plans: getPlanService(),
    subjects: getSubjectService(),
    sessions: getSessionService(),
    reviews: getReviewService(),
  });
  return cachedArchivedPlanService;
}

let cachedExportService: ExportService | null = null;

export function getExportService(): ExportService {
  cachedExportService ??= createExportService(createSupabaseExportRepository(getSupabaseClient()));
  return cachedExportService;
}

export function getPlanService(): PlanService {
  cachedPlanService ??= createPlanService(createSupabasePlanRepository(getSupabaseClient()));
  return cachedPlanService;
}

let cachedAccountService: AccountService | null = null;

export function getAccountService(): AccountService {
  cachedAccountService ??= createAccountService(createSupabaseAccountRepository(getSupabaseClient()));
  return cachedAccountService;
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
