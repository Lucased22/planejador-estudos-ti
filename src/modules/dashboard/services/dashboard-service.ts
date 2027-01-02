import type { PlanService } from '@/modules/plans/services/plan-service';
import type { Plan } from '@/modules/plans/types';
import type { ReviewService } from '@/modules/reviews/services/review-service';
import type { Review } from '@/modules/reviews/types';
import type { SchedulingService } from '@/modules/scheduling/services/scheduling-service';
import type { SessionService } from '@/modules/study-sessions/services/session-service';
import type { StudySession } from '@/modules/study-sessions/types';
import type { SubjectService } from '@/modules/subjects/services/subject-service';
import type { Subject } from '@/modules/subjects/types';

export interface DashboardData {
  plan: Plan;
  subjects: Subject[];
  sessions: StudySession[];
  reviews: Review[];
  availability: number[] | null;
}

export interface DashboardService {
  /** Dados do Plano ativo; nulo quando não há um. */
  load(): Promise<DashboardData | null>;
}

export function createDashboardService(sources: {
  plans: Pick<PlanService, 'list'>;
  subjects: Pick<SubjectService, 'listByPlan'>;
  sessions: Pick<SessionService, 'listByPlan'>;
  reviews: Pick<ReviewService, 'listPending'>;
  schedule: Pick<SchedulingService, 'load'>;
}): DashboardService {
  return {
    async load() {
      const plan = (await sources.plans.list()).find((item) => item.isActive);
      if (!plan) return null;
      const [subjects, sessions, reviews, { availability }] = await Promise.all([
        sources.subjects.listByPlan(plan.id),
        sources.sessions.listByPlan(plan.id),
        sources.reviews.listPending(plan.id),
        sources.schedule.load(plan.id),
      ]);
      return { plan, subjects, sessions, reviews, availability: availability?.minutes ?? null };
    },
  };
}
