import { failure } from './rule-error';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SubjectRepository, Topic, TopicStatus } from '@/modules/subjects/types';
import {
  DuplicateSubjectError,
  StaleRecordError,
  RecordUnavailableError,
} from '@/modules/subjects/services/subject-service';

interface TopicRow {
  id: string;
  name: string;
  status: TopicStatus;
  version: number;
}

interface SubjectRow {
  id: string;
  name: string;
  weight: number;
  difficulty: number;
  is_active: boolean;
  version: number;
  topics: TopicRow[];
}

const UNIQUE_VIOLATION = '23505';
// A API devolve no máximo 1000 linhas por consulta.
const PAGE_SIZE = 500;

export function createSupabaseSubjectRepository(client: SupabaseClient): SubjectRepository {
  async function call(name: string, params: object, fallback: string) {
    const { error } = await client.rpc(name, params);
    if (!error) return;
    if (error.code === 'PT409') throw new StaleRecordError();
    if (error.code === 'P0002') throw new RecordUnavailableError();
    if (error.code === UNIQUE_VIOLATION && name.endsWith('_subject')) throw new DuplicateSubjectError();
    throw failure(error, fallback);
  }

  return {
    async listByPlan(planId) {
      const rows: SubjectRow[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await client
          .from('subjects')
          .select('id, name, weight, difficulty, is_active, version, topics(id, name, status, version)')
          .eq('plan_id', planId)
          .order('position')
          .order('position', { referencedTable: 'topics' })
          .range(from, from + PAGE_SIZE - 1)
          .returns<SubjectRow[]>();
        if (error) throw new Error('Não foi possível carregar as Disciplinas.');
        rows.push(...data);
        if (data.length < PAGE_SIZE) break;
      }
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        weight: row.weight,
        difficulty: row.difficulty,
        isActive: row.is_active,
        version: row.version,
        topics: row.topics.map((topic): Topic => ({ ...topic })),
      }));
    },

    createSubject: (id, planId, { name, weight, difficulty }) =>
      call(
        'create_subject',
        { p_id: id, p_plan_id: planId, p_name: name, p_weight: weight, p_difficulty: difficulty },
        'Não foi possível criar a Disciplina.',
      ),

    updateSubject: (subject, { name, weight, difficulty, isActive }) =>
      call(
        'update_subject',
        {
          p_id: subject.id,
          p_version: subject.version,
          p_name: name ?? null,
          p_weight: weight ?? null,
          p_difficulty: difficulty ?? null,
          p_is_active: isActive ?? null,
        },
        'Não foi possível salvar a Disciplina.',
      ),

    createTopic: (id, subjectId, name) =>
      call(
        'create_topic',
        { p_id: id, p_subject_id: subjectId, p_name: name },
        'Não foi possível criar o Tópico.',
      ),

    updateTopic: async (topic, { name }) => {
      if (name === undefined) return;
      await call(
        'update_topic',
        { p_id: topic.id, p_version: topic.version, p_name: name },
        'Não foi possível salvar o Tópico.',
      );
    },

    setTopicStatus: (topic, status) =>
      call(
        'set_topic_status',
        { p_topic_id: topic.id, p_version: topic.version, p_status: status },
        'Não foi possível salvar o Tópico.',
      ),
  };
}
