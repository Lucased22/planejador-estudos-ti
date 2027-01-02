import type { CalendarDate } from '@/modules/plans/types';
import type { SessionChanges } from '@/modules/study-sessions/types';
import type { VersionedRef } from '@/modules/subjects/types';

export type ReviewStatus = 'pending' | 'completed' | 'dismissed';

export interface TopicCompletion {
  id: string;
  topicId: string;
  subjectId: string;
  completedOn: CalendarDate;
}

export interface ScheduledReview {
  id: string;
  completionId: string;
  topicId: string;
  subjectId: string;
  intervalDays: number;
  dueDate: CalendarDate;
}

export interface Review extends ScheduledReview {
  status: ReviewStatus;
  version: number;
}

export interface ReviewSettings {
  intervals: number[];
  /** Nulo enquanto o Plano usa os intervalos padrão. */
  version: number | null;
}

export interface ReviewRepository {
  listPending(planId: string): Promise<Review[]>;
  loadSettings(planId: string): Promise<ReviewSettings | null>;
  saveSettings(planId: string, intervals: number[], expectedVersion: number | null): Promise<void>;
  completeTopic(topic: VersionedRef, completion: TopicCompletion, reviews: ScheduledReview[]): Promise<void>;
  postpone(review: VersionedRef, dueDate: CalendarDate): Promise<void>;
  dismiss(review: VersionedRef): Promise<void>;
  complete(review: VersionedRef, sessionId: string, session: SessionChanges): Promise<void>;
}
