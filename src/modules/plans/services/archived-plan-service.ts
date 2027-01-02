import type { ReviewService } from '@/modules/reviews/services/review-service';
import type { Review } from '@/modules/reviews/types';
import type { SessionService } from '@/modules/study-sessions/services/session-service';
import type { StudySession } from '@/modules/study-sessions/types';
import type { SubjectService } from '@/modules/subjects/services/subject-service';
import type { Subject } from '@/modules/subjects/types';
import type { Plan } from '../types';
import type { PlanService } from './plan-service';

export interface ArchivedPlanHistory {
  plan: Plan;
  subjects: Subject[];
  sessions: StudySession[];
  reviews: Review[];
}

export interface ArchivedPlanService {
  /** Nulo quando o Plano não existe ou não está arquivado. */
  load(planId: string): Promise<ArchivedPlanHistory | null>;
}

export function createArchivedPlanService(sources: {
  plans: Pick<PlanService, 'listArchived'>;
  subjects: Pick<SubjectService, 'listByPlan'>;
  sessions: Pick<SessionService, 'listByPlan'>;
  reviews: Pick<ReviewService, 'listPending'>;
}): ArchivedPlanService {
  return {
    async load(planId) {
      const plan = (await sources.plans.listArchived()).find((item) => item.id === planId);
      if (!plan) return null;
      const [subjects, sessions, reviews] = await Promise.all([
        sources.subjects.listByPlan(planId),
        sources.sessions.listByPlan(planId),
        sources.reviews.listPending(planId),
      ]);
      return { plan, subjects, sessions, reviews };
    },
  };
}
