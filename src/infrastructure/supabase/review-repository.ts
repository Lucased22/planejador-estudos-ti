import { failure } from './rule-error';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ReviewChangedError } from '@/modules/reviews/services/review-service';
import type { Review, ReviewRepository, ReviewStatus } from '@/modules/reviews/types';
import {
  RecordUnavailableError,
  StaleRecordError,
} from '@/modules/subjects/services/subject-service';
import type { VersionedRef } from '@/modules/subjects/types';

interface ReviewRow {
  id: string;
  completion_id: string;
  topic_id: string;
  subject_id: string;
  interval_days: number;
  due_on: string;
  status: ReviewStatus;
  version: number;
}

// A API devolve no máximo 1000 linhas por consulta.
const PAGE_SIZE = 1000;
const NOT_FOUND = 'P0002';
const CONFLICT = 'PT409';

export function createSupabaseReviewRepository(client: SupabaseClient): ReviewRepository {
  async function call(name: string, params: object, fallback: string, conflict?: string) {
    const { error } = await client.rpc(name, params);
    if (!error) return;
    if (error.code === CONFLICT || error.code === NOT_FOUND) throw new ReviewChangedError(conflict);
    throw failure(error, fallback);
  }

  const update = (review: VersionedRef, dueOn: string | null, fallback: string) =>
    call('update_review', { p_id: review.id, p_version: review.version, p_due_on: dueOn }, fallback);

  return {
    async listPending(planId) {
      const reviews: Review[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await client
          .from('reviews')
          .select('id, completion_id, topic_id, subject_id, interval_days, due_on, status, version')
          .eq('plan_id', planId)
          .eq('status', 'pending')
          .order('due_on')
          .order('created_at')
          .order('id')
          .range(from, from + PAGE_SIZE - 1)
          .returns<ReviewRow[]>();
        if (error) throw new Error('Não foi possível carregar as Revisões.');
        reviews.push(
          ...data.map((row) => ({
            id: row.id,
            completionId: row.completion_id,
            topicId: row.topic_id,
            subjectId: row.subject_id,
            intervalDays: row.interval_days,
            dueDate: row.due_on,
            status: row.status,
            version: row.version,
          })),
        );
        if (data.length < PAGE_SIZE) return reviews;
      }
    },

    async loadSettings(planId) {
      const { data, error } = await client
        .from('review_settings')
        .select('intervals, version')
        .eq('plan_id', planId)
        .maybeSingle<{ intervals: number[]; version: number }>();
      if (error) throw new Error('Não foi possível carregar os intervalos de Revisão.');
      return data;
    },

    saveSettings: (planId, intervals, expectedVersion) =>
      call(
        'save_review_settings',
        { p_plan_id: planId, p_intervals: intervals, p_version: expectedVersion },
        'Não foi possível salvar os intervalos.',
        'Os intervalos foram alterados em outro dispositivo. Os dados foram recarregados.',
      ),

    async completeTopic(topic, completion, reviews) {
      const { error } = await client.rpc('complete_topic', {
        p_completion_id: completion.id,
        p_topic_id: topic.id,
        p_version: topic.version,
        p_completed_on: completion.completedOn,
        p_reviews: reviews.map((r) => ({
          id: r.id,
          interval_days: r.intervalDays,
          due_on: r.dueDate,
        })),
      });
      if (!error) return;
      if (error.code === CONFLICT) throw new StaleRecordError();
      if (error.code === NOT_FOUND) throw new RecordUnavailableError();
      throw failure(error, 'Não foi possível concluir o Tópico.');
    },

    postpone: (review, dueDate) => update(review, dueDate, 'Não foi possível adiar a Revisão.'),
    dismiss: (review) => update(review, null, 'Não foi possível dispensar a Revisão.'),

    complete: (review, sessionId, session) =>
      call(
        'complete_review',
        {
          p_id: review.id,
          p_version: review.version,
          p_session_id: sessionId,
          p_topic_id: session.topicId,
          p_studied_on: session.date,
          p_duration_minutes: session.minutes,
          p_questions_answered: session.answered,
          p_questions_correct: session.correct,
        },
        'Não foi possível concluir a Revisão.',
        'Esta Revisão foi alterada em outro dispositivo. A Sessão não foi registrada. Confira a lista de Revisões.',
      ),
  };
}
