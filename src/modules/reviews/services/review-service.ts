import type { CalendarDate } from '@/modules/plans/types';
import { defaultAvailability } from '@/modules/scheduling/services/cycle-rules';
import type { SchedulingService } from '@/modules/scheduling/services/scheduling-service';
import { requireValidSession } from '@/modules/study-sessions/services/session-service';
import type { SessionChanges } from '@/modules/study-sessions/types';
import type { VersionedRef } from '@/modules/subjects/types';
import type { Review, ReviewRepository, ReviewSettings, TopicCompletion } from '../types';
import {
  DEFAULT_INTERVALS,
  postponeReview,
  scheduleReviews,
  validateIntervals,
} from './review-rules';

export class ReviewValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReviewValidationError';
  }
}

export class ReviewChangedError extends Error {
  constructor(message = 'Esta Revisão foi alterada em outro dispositivo. Os dados foram recarregados.') {
    super(message);
    this.name = 'ReviewChangedError';
  }
}

export interface ReviewCompletion {
  review: Review;
  minutes: number;
}

export interface ReviewService {
  listPending(planId: string): Promise<Review[]>;
  loadForCompletion(planId: string, id: string): Promise<ReviewCompletion | null>;
  loadSettings(planId: string): Promise<ReviewSettings>;
  saveSettings(planId: string, intervals: number[], expectedVersion: number | null): Promise<void>;
  completeTopic(
    planId: string,
    subjectId: string,
    topic: VersionedRef,
    completion: Pick<TopicCompletion, 'id' | 'completedOn'>,
  ): Promise<void>;
  postpone(review: Review, dueDate: CalendarDate, today: CalendarDate): Promise<void>;
  dismiss(review: VersionedRef): Promise<void>;
  complete(
    review: Review,
    sessionId: string,
    session: SessionChanges,
    today: CalendarDate,
  ): Promise<void>;
}

export function createReviewService(
  repository: ReviewRepository,
  scheduling: Pick<SchedulingService, 'load'>,
): ReviewService {
  const loadSettings = async (planId: string) =>
    (await repository.loadSettings(planId)) ?? { intervals: DEFAULT_INTERVALS, version: null };

  return {
    listPending: (planId) => repository.listPending(planId),
    loadForCompletion: async (planId, id) => {
      const [reviews, { availability }] = await Promise.all([
        repository.listPending(planId),
        scheduling.load(planId),
      ]);
      const review = reviews.find((item) => item.id === id);
      if (!review) return null;
      return { review, minutes: (availability ?? defaultAvailability()).reviewMinutes };
    },
    loadSettings,
    saveSettings: async (planId, intervals, expectedVersion) => {
      const error = validateIntervals(intervals);
      if (error) throw new ReviewValidationError(error);
      await repository.saveSettings(planId, [...intervals].sort((a, b) => a - b), expectedVersion);
    },
    completeTopic: async (planId, subjectId, topic, { id, completedOn }) => {
      const { intervals } = await loadSettings(planId);
      const completion = { id, completedOn, subjectId, topicId: topic.id };
      const reviews = scheduleReviews(completion, intervals, () => crypto.randomUUID());
      await repository.completeTopic(topic, completion, reviews);
    },
    postpone: async (review, dueDate, today) => {
      const result = postponeReview([review], review.id, dueDate, today);
      if (!result.ok) throw new ReviewValidationError(result.error);
      await repository.postpone(review, dueDate);
    },
    dismiss: (review) => repository.dismiss(review),
    complete: async (review, sessionId, session, today) => {
      const value = requireValidSession(
        { ...session, subjectId: review.subjectId, type: 'review' },
        today,
      );
      await repository.complete(review, sessionId, value);
    },
  };
}
