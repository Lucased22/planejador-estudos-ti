import { failure } from './rule-error';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  BlockChangedError,
  SessionPlanUnavailableError,
} from '@/modules/study-sessions/services/session-service';
import {
  TimerChangedError,
  TimerExistsError,
  TimerGoneError,
} from '@/modules/study-sessions/services/timer-service';
import type { TimerRepository } from '@/modules/study-sessions/types';
import { sessionParams } from './session-repository';

interface TimerRow {
  id: string;
  plan_id: string;
  subject_id: string;
  cycle_item_id: string | null;
  block_minutes: number;
  started_at: string | null;
  accumulated_seconds: number;
  created_at: string;
  version: number;
  server_now: string;
}

export function createSupabaseTimerRepository(client: SupabaseClient): TimerRepository {
  async function call(name: string, params: object, fallback: string) {
    const { error } = await client.rpc(name, params);
    if (!error) return;
    switch (error.code) {
      case 'PT409':
        throw new BlockChangedError();
      case 'PT412':
        throw new TimerChangedError();
      case 'PT423':
        throw new TimerExistsError();
      case 'PT410':
        throw new TimerGoneError();
      case 'P0002':
        throw new SessionPlanUnavailableError();
      default:
        throw failure(error, fallback);
    }
  }

  return {
    async load() {
      const { data, error } = await client.rpc('get_study_timer');
      if (error) throw new Error('Não foi possível carregar o Cronômetro.');
      const [row] = data as TimerRow[];
      if (!row) return null;
      return {
        id: row.id,
        planId: row.plan_id,
        subjectId: row.subject_id,
        blockId: row.cycle_item_id,
        blockMinutes: row.block_minutes,
        startedAt: row.started_at === null ? null : Date.parse(row.started_at),
        accumulatedSeconds: row.accumulated_seconds,
        createdAt: Date.parse(row.created_at),
        clockOffset: Date.parse(row.server_now) - Date.now(),
        version: row.version,
      };
    },
    start: (id, planId, blockId) =>
      call(
        'start_study_timer',
        { p_id: id, p_plan_id: planId, p_cycle_item_id: blockId },
        'Não foi possível iniciar o Cronômetro.',
      ),
    setPaused: (timer, paused) =>
      call(
        'set_study_timer_paused',
        { p_id: timer.id, p_version: timer.version, p_paused: paused },
        paused ? 'Não foi possível pausar o Cronômetro.' : 'Não foi possível retomar o Cronômetro.',
      ),
    finish: (timer, changes, block) =>
      call(
        'finish_study_timer',
        {
          p_id: timer.id,
          p_version: timer.version,
          ...sessionParams(changes),
          p_cycle_item_id: block?.id ?? null,
          p_cycle_item_version: block?.version ?? null,
          p_keep_remainder: block?.keepRemainder ?? false,
        },
        'Não foi possível finalizar o Cronômetro.',
      ),
    discard: (timer) =>
      call(
        'discard_study_timer',
        { p_id: timer.id, p_version: timer.version },
        'Não foi possível descartar o Cronômetro.',
      ),
  };
}
