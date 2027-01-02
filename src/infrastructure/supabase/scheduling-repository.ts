import { failure } from './rule-error';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ScheduleConflictError,
  ScheduleUnavailableError,
} from '@/modules/scheduling/services/scheduling-service';
import {
  DuplicateSubjectError,
  RecordUnavailableError,
  StaleRecordError,
} from '@/modules/subjects/services/subject-service';
import { sameAvailability } from '@/modules/scheduling/services/cycle-rules';
import type {
  Availability,
  BlockStatus,
  CycleRound,
  SchedulingRepository,
} from '@/modules/scheduling/types';

interface AvailabilityRow {
  minutes: number[];
  block_minutes: number;
  review_minutes: number;
  version: number;
}

interface CycleItemRow {
  id: string;
  subject_id: string;
  duration_minutes: number;
  status: BlockStatus;
  version: number;
}

const COLUMNS = 'minutes, block_minutes, review_minutes, version';
const LOAD_FAILURE = 'Não foi possível carregar a Disponibilidade e o Ciclo.';
const SAVE_FAILURE = 'Não foi possível salvar a Disponibilidade.';
const UNIQUE_VIOLATION = '23505';
const RLS_VIOLATION = '42501';
const NOT_FOUND = 'P0002';
const CONFLICT = 'PT409';
// Mantém a URL da consulta curta.
const ID_CHUNK = 100;

export function createSupabaseSchedulingRepository(client: SupabaseClient): SchedulingRepository {
  async function readAvailability(planId: string, failure: string): Promise<Availability | null> {
    const { data, error } = await client
      .from('weekly_availability')
      .select(COLUMNS)
      .eq('plan_id', planId)
      .maybeSingle<AvailabilityRow>();
    if (error) throw new Error(failure);
    return (
      data && {
        minutes: data.minutes,
        blockMinutes: data.block_minutes,
        reviewMinutes: data.review_minutes,
        version: data.version,
      }
    );
  }

  async function readRound(planId: string): Promise<CycleRound | null> {
    const last = await client
      .from('cycle_items')
      .select('round_number')
      .eq('plan_id', planId)
      .order('round_number', { ascending: false })
      .limit(1)
      .maybeSingle<{ round_number: number }>();
    if (last.error) throw new Error(LOAD_FAILURE);
    if (!last.data) return null;

    const { data, error } = await client
      .from('cycle_items')
      .select('id, subject_id, duration_minutes, status, version')
      .eq('plan_id', planId)
      .eq('round_number', last.data.round_number)
      .order('position')
      .returns<CycleItemRow[]>();
    if (error) throw new Error(LOAD_FAILURE);
    return {
      number: last.data.round_number,
      blocks: data.map((row) => ({
        id: row.id,
        subjectId: row.subject_id,
        minutes: row.duration_minutes,
        status: row.status,
        version: row.version,
      })),
    };
  }

  return {
    async load(planId) {
      const [availability, round] = await Promise.all([
        readAvailability(planId, LOAD_FAILURE),
        readRound(planId),
      ]);
      return { availability, round };
    },

    async saveAvailability(planId, input, expectedVersion) {
      const values = {
        minutes: input.minutes,
        block_minutes: input.blockMinutes,
        review_minutes: input.reviewMinutes,
      };
      const table = client.from('weekly_availability');
      if (expectedVersion === null) {
        const { error } = await table.insert({ plan_id: planId, ...values });
        if (!error) return;
        if (error.code === RLS_VIOLATION) throw new ScheduleUnavailableError();
        if (error.code !== UNIQUE_VIOLATION) throw new Error(SAVE_FAILURE);
      } else {
        const { data, error } = await table
          .update(values)
          .eq('plan_id', planId)
          .eq('version', expectedVersion)
          .select('plan_id')
          .maybeSingle();
        if (error) throw new Error(SAVE_FAILURE);
        if (data) return;
      }

      const current = await readAvailability(planId, SAVE_FAILURE);
      if (!current || current.version === expectedVersion) throw new ScheduleUnavailableError();
      // Repetição de uma gravação cuja resposta se perdeu.
      if (!sameAvailability(current, input)) throw new ScheduleConflictError();
    },

    async blocksInUse(planId, blockIds) {
      const wanted = new Set(blockIds);
      const found = new Set<string>();
      const timer = await client
        .from('timer_state')
        .select('cycle_item_id')
        .eq('plan_id', planId)
        .maybeSingle<{ cycle_item_id: string | null }>();
      if (timer.error) throw new Error(LOAD_FAILURE);
      if (timer.data?.cycle_item_id && wanted.has(timer.data.cycle_item_id)) {
        found.add(timer.data.cycle_item_id);
      }
      for (let start = 0; start < blockIds.length; start += ID_CHUNK) {
        const { data, error } = await client
          .from('study_sessions')
          .select('cycle_item_id')
          .eq('plan_id', planId)
          .in('cycle_item_id', blockIds.slice(start, start + ID_CHUNK))
          .returns<{ cycle_item_id: string }[]>();
        if (error) throw new Error(LOAD_FAILURE);
        data.forEach((row) => found.add(row.cycle_item_id));
      }
      return [...found];
    },

    async recalculate({ planId, roundNumber, subject, subjects, pending, added }) {
      const { error } = await client.rpc('recalculate_cycle', {
        p_plan_id: planId,
        p_round_number: roundNumber,
        p_subject_id: subject.id,
        p_name: subject.name,
        p_weight: subject.weight,
        p_difficulty: subject.difficulty,
        p_is_active: subject.isActive,
        p_subjects: subjects,
        p_items: pending,
        p_blocks: added.map((block) => ({
          subject_id: block.subjectId,
          duration_minutes: block.minutes,
        })),
      });
      if (!error) return;
      if (error.code === CONFLICT) {
        const conflict = new StaleRecordError();
        conflict.message =
          'O Ciclo ou as Disciplinas mudaram em outro dispositivo. Os dados foram recarregados.';
        throw conflict;
      }
      if (error.code === NOT_FOUND) throw new RecordUnavailableError();
      if (error.code === UNIQUE_VIOLATION) throw new DuplicateSubjectError();
      throw failure(error, 'Não foi possível recalcular o Ciclo.');
    },

    async reorderBlocks(planId, roundNumber, order) {
      const { error } = await client.rpc('reorder_cycle_items', {
        p_plan_id: planId,
        p_round_number: roundNumber,
        p_items: order.map(({ id, version }) => ({ id, version })),
      });
      if (!error) return;
      if (error.code === CONFLICT) throw new ScheduleConflictError();
      if (error.code === NOT_FOUND) throw new ScheduleUnavailableError();
      throw new Error('Não foi possível mudar a ordem dos Blocos.');
    },

    async createRound(planId, roundNumber, availabilityVersion, blocks) {
      const { error } = await client.rpc('create_cycle_round', {
        p_plan_id: planId,
        p_round_number: roundNumber,
        p_availability_version: availabilityVersion,
        p_blocks: blocks.map((block) => ({
          subject_id: block.subjectId,
          duration_minutes: block.minutes,
        })),
      });
      if (!error) return;
      if (error.code === CONFLICT) throw new ScheduleConflictError();
      if (error.code === NOT_FOUND) throw new ScheduleUnavailableError();
      throw failure(error, 'Não foi possível gerar o Ciclo.');
    },
  };
}
