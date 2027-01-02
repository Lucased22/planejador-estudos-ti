import { failure } from './rule-error';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  BlockChangedError,
  SessionChangedError,
  SessionGoneError,
  SessionPlanUnavailableError,
} from '@/modules/study-sessions/services/session-service';
import type {
  SessionChanges,
  SessionRepository, SessionType, StudySession } from '@/modules/study-sessions/types';

interface SessionRow {
  id: string;
  subject_id: string;
  topic_id: string | null;
  cycle_item_id: string | null;
  type: SessionType;
  studied_on: string;
  duration_minutes: number;
  questions_answered: number | null;
  questions_correct: number | null;
  version: number;
}

// A API devolve no máximo 1000 linhas por consulta.
const PAGE_SIZE = 1000;
const NOT_FOUND = 'P0002';
const CONFLICT = 'PT409';

const mapSession = (row: SessionRow): StudySession => ({
  id: row.id,
  subjectId: row.subject_id,
  topicId: row.topic_id,
  blockId: row.cycle_item_id,
  type: row.type,
  date: row.studied_on,
  minutes: row.duration_minutes,
  answered: row.questions_answered,
  correct: row.questions_correct,
  version: row.version,
});

export const sessionParams = (input: SessionChanges) => ({
  p_topic_id: input.topicId,
  p_type: input.type,
  p_studied_on: input.date,
  p_duration_minutes: input.minutes,
  p_questions_answered: input.answered,
  p_questions_correct: input.correct,
});

export function createSupabaseSessionRepository(client: SupabaseClient): SessionRepository {
  return {
    async listByPlan(planId) {
      const sessions: StudySession[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await client
          .from('study_sessions')
          .select(
            'id, subject_id, topic_id, cycle_item_id, type, studied_on, duration_minutes, questions_answered, questions_correct, version',
          )
          .eq('plan_id', planId)
          .order('studied_on', { ascending: false })
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, from + PAGE_SIZE - 1)
          .returns<SessionRow[]>();
        if (error) throw new Error('Não foi possível carregar o histórico.');
        sessions.push(...data.map(mapSession));
        if (data.length < PAGE_SIZE) return sessions;
      }
    },

    async update(session, changes) {
      const { error } = await client.rpc('update_study_session', {
        p_id: session.id,
        p_version: session.version,
        ...sessionParams(changes),
      });
      if (!error) return;
      if (error.code === CONFLICT) throw new SessionChangedError();
      if (error.code === NOT_FOUND) throw new SessionGoneError();
      throw failure(error, 'Não foi possível salvar a Sessão.');
    },

    async remove(session) {
      const { error } = await client.rpc('delete_study_session', {
        p_id: session.id,
        p_version: session.version,
      });
      if (!error) return;
      if (error.code === CONFLICT) throw new SessionChangedError();
      if (error.code === NOT_FOUND) throw new SessionPlanUnavailableError();
      throw new Error('Não foi possível apagar a Sessão.');
    },

    async record(id, planId, input, block) {
      const { error } = await client.rpc('record_study_session', {
        p_id: id,
        p_plan_id: planId,
        p_subject_id: input.subjectId,
        ...sessionParams(input),
        p_cycle_item_id: block?.id ?? null,
        p_cycle_item_version: block?.version ?? null,
        p_keep_remainder: block?.keepRemainder ?? false,
      });
      if (!error) return;
      if (error.code === CONFLICT) throw new BlockChangedError();
      if (error.code === NOT_FOUND) throw new SessionPlanUnavailableError();
      throw failure(error, 'Não foi possível registrar a Sessão.');
    },
  };
}
