import type { SupabaseClient } from '@supabase/supabase-js';
import type { SubjectRepository, Topic, TopicStatus, VersionedRef } from '@/modules/subjects/types';
import {
  DuplicateSubjectError,
  SubjectConflictError,
  SubjectUnavailableError,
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

type Table = 'subjects' | 'topics';
type Values = Record<string, string | number | boolean>;

const UNIQUE_VIOLATION = '23505';

function writeError(code: string, table: Table, fallback: string): Error {
  return code === UNIQUE_VIOLATION && table === 'subjects'
    ? new DuplicateSubjectError()
    : new Error(fallback);
}

export function createSupabaseSubjectRepository(client: SupabaseClient): SubjectRepository {
  async function read(table: Table, id: string, columns: string, fallback: string) {
    const { data, error } = await client
      .from(table)
      .select(`version, ${columns}`)
      .eq('id', id)
      .maybeSingle<Values & { version: number }>();
    if (error) throw new Error(fallback);
    return data;
  }

  const matches = (row: Values, values: Values) =>
    Object.entries(values).every(([key, value]) => row[key] === value);

  async function update(
    table: Table,
    { id, version }: VersionedRef,
    values: Values,
    fallback: string,
  ) {
    const { data, error } = await client
      .from(table)
      .update(values)
      .eq('id', id)
      .eq('version', version)
      .select('id')
      .maybeSingle();
    if (error) throw writeError(error.code, table, fallback);
    if (data) return;

    const current = await read(table, id, Object.keys(values).join(', '), fallback);
    if (!current || current.version === version) throw new SubjectUnavailableError();
    // Repetição de uma gravação cuja resposta se perdeu.
    if (!matches(current, values)) throw new SubjectConflictError();
  }

  async function create(
    table: Table,
    id: string,
    parent: Values,
    values: Values,
    fallback: string,
  ) {
    const { error } = await client.from(table).insert({ id, ...parent, ...values });
    if (!error) return;
    if (error.code !== UNIQUE_VIOLATION) throw new Error(fallback);

    const existing = await read(table, id, Object.keys(values).join(', '), fallback);
    if (!existing) throw writeError(error.code, table, fallback);
    if (matches(existing, values)) return;
    // Uma tentativa anterior com o mesmo id gravou outros valores.
    if (existing.version !== 1) throw new SubjectConflictError();
    await update(table, { id, version: 1 }, values, fallback);
  }

  return {
    async listByPlan(planId) {
      const { data, error } = await client
        .from('subjects')
        .select('id, name, weight, difficulty, is_active, version, topics(id, name, status, version)')
        .eq('plan_id', planId)
        .order('position')
        .order('position', { referencedTable: 'topics' })
        .returns<SubjectRow[]>();
      if (error) throw new Error('Não foi possível carregar as Disciplinas.');
      return data.map((row) => ({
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
      create(
        'subjects',
        id,
        { plan_id: planId },
        { name, weight, difficulty },
        'Não foi possível criar a Disciplina.',
      ),

    updateSubject(subject, { isActive, ...rest }) {
      const values: Values = { ...rest };
      if (isActive !== undefined) values.is_active = isActive;
      return update('subjects', subject, values, 'Não foi possível salvar a Disciplina.');
    },

    createTopic: (id, subjectId, name) =>
      create('topics', id, { subject_id: subjectId }, { name }, 'Não foi possível criar o Tópico.'),

    updateTopic: (topic, changes) =>
      update('topics', topic, { ...changes }, 'Não foi possível salvar o Tópico.'),
  };
}
