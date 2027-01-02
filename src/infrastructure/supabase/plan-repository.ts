import { failure } from './rule-error';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Plan, PlanRepository } from '@/modules/plans/types';
import { DELETION_NAME_MISMATCH } from '@/modules/plans/services/plan-rules';
import {
  PlanConflictError,
  PlanHasTimerError,
  PlanUnavailableError,
  PlanValidationError,
} from '@/modules/plans/services/plan-service';

interface StudyPlanRow {
  id: string;
  name: string;
  exam_date: string | null;
  is_active: boolean;
  version: number;
}

const COLUMNS = 'id, name, exam_date, is_active, version';
const NOT_FOUND = 'P0002';

function mapPlan(row: StudyPlanRow): Plan {
  return {
    id: row.id,
    name: row.name,
    examDate: row.exam_date,
    isActive: row.is_active,
    version: row.version,
  };
}

export function createSupabasePlanRepository(client: SupabaseClient): PlanRepository {
  return {
    async list() {
      const { data, error } = await client
        .from('study_plans')
        .select(COLUMNS)
        .is('archived_at', null)
        .order('created_at')
        .order('id')
        .returns<StudyPlanRow[]>();
      if (error) {
        throw new Error('Não foi possível carregar os Planos.');
      }
      return data.map(mapPlan);
    },

    async create(id, { name, examDate }) {
      const { data, error } = await client
        .rpc('create_study_plan', { p_id: id, p_name: name, p_exam_date: examDate })
        .single<StudyPlanRow>();
      if (error?.code === 'PT422') {
        // O serviço corrige o Plano com controle de versão.
        const existing = await client.from('study_plans').select(COLUMNS).eq('id', id).maybeSingle<StudyPlanRow>();
        if (existing.data) return mapPlan(existing.data);
      }
      if (error) {
        throw failure(error, 'Não foi possível criar o Plano.');
      }
      return mapPlan(data);
    },

    async createFromModel(id, model) {
      const { data, error } = await client
        .rpc('create_study_plan_from_model', {
          p_id: id,
          p_name: model.name,
          p_subjects: model.subjects,
          p_exam_date: model.exam_date,
        })
        .single<StudyPlanRow>();
      if (error) {
        throw failure(error, 'Não foi possível criar o Plano.');
      }
      return mapPlan(data);
    },

    async update(id, { name, examDate }, expectedVersion) {
      const failure = 'Não foi possível salvar o Plano.';
      const { data, error } = await client
        .from('study_plans')
        .update({ name, exam_date: examDate })
        .eq('id', id)
        .eq('version', expectedVersion)
        .is('archived_at', null)
        .select(COLUMNS)
        .maybeSingle<StudyPlanRow>();
      if (error) {
        throw new Error(failure);
      }
      if (data) {
        return mapPlan(data);
      }

      const current = await client
        .from('study_plans')
        .select(COLUMNS)
        .eq('id', id)
        .is('archived_at', null)
        .maybeSingle<StudyPlanRow>();
      if (current.error) {
        throw new Error(failure);
      }
      if (!current.data) {
        throw new PlanUnavailableError();
      }
      // Repetição de uma gravação cuja resposta se perdeu.
      if (current.data.name === name && current.data.exam_date === examDate) {
        return mapPlan(current.data);
      }
      throw new PlanConflictError();
    },

    async listArchived() {
      const { data, error } = await client
        .from('study_plans')
        .select(COLUMNS)
        .not('archived_at', 'is', null)
        .order('archived_at', { ascending: false })
        .order('id')
        .returns<StudyPlanRow[]>();
      if (error) throw new Error('Não foi possível carregar os Planos arquivados.');
      return data.map(mapPlan);
    },

    async archive(id, expectedVersion) {
      const { error } = await client.rpc('archive_study_plan', {
        p_id: id,
        p_version: expectedVersion,
      });
      if (!error) return;
      if (error.code === NOT_FOUND) throw new PlanUnavailableError();
      if (error.code === 'PT409') throw new PlanConflictError();
      if (error.code === 'PT423') throw new PlanHasTimerError();
      throw new Error('Não foi possível arquivar o Plano.');
    },

    async remove(id, confirmation) {
      const { error } = await client.rpc('delete_study_plan', { p_id: id, p_name: confirmation });
      if (!error) return;
      if (error.code === NOT_FOUND) throw new PlanUnavailableError();
      if (error.code === '22023') throw new PlanValidationError({ name: DELETION_NAME_MISMATCH });
      throw new Error('Não foi possível excluir o Plano.');
    },

    async activate(id) {
      const { data, error } = await client
        .rpc('activate_study_plan', { p_id: id })
        .single<StudyPlanRow>();
      if (error?.code === NOT_FOUND) {
        throw new PlanUnavailableError();
      }
      if (error) {
        throw new Error('Não foi possível trocar o Plano ativo.');
      }
      return mapPlan(data);
    },
  };
}
