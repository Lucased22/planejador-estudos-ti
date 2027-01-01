// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import {
  createSubjectService,
  DuplicateSubjectError,
  StaleRecordError,
  RecordUnavailableError,
  SubjectValidationError,
} from '@/modules/subjects/services/subject-service';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

async function newUser() {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signUp({
    email: `disciplinas-${randomUUID()}@exemplo.com`,
    password: 'senha-segura-123',
  });
  if (error) throw error;
  const plan = await createSupabasePlanRepository(client).create(randomUUID(), {
    name: 'ANPD',
    examDate: null,
  });
  const repository = createSupabaseSubjectRepository(client);
  const subjects = createSubjectService(repository);
  return { client, userId: data.user!.id, planId: plan.id, repository, subjects };
}

const redes = { name: 'Redes', weight: 4, difficulty: 3 };

async function withSubject() {
  const user = await newUser();
  const subjectId = randomUUID();
  await user.subjects.createSubject(subjectId, user.planId, redes);
  const read = async () => (await user.subjects.listByPlan(user.planId))[0];
  return { ...user, subjectId, read };
}

describe.skipIf(!SUPABASE_ANON_KEY)('Disciplinas e Tópicos (RF03, RN01, RNF07)', () => {
  it('cadastra Disciplina sem Tópicos e não duplica ao repetir', async () => {
    const { subjects, planId, subjectId } = await withSubject();
    await subjects.createSubject(subjectId, planId, redes);

    expect(await subjects.listByPlan(planId)).toEqual([
      { id: subjectId, ...redes, isActive: true, version: 1, topics: [] },
    ]);
  });

  it('recusa Disciplina com nome repetido no mesmo Plano', async () => {
    const { subjects, planId } = await withSubject();
    await expect(
      subjects.createSubject(randomUUID(), planId, { ...redes, name: 'redes' }),
    ).rejects.toBeInstanceOf(DuplicateSubjectError);
  });

  it('recusa peso e dificuldade fora da faixa no serviço e no banco', async () => {
    const { subjects, repository, planId } = await withSubject();
    await expect(
      subjects.createSubject(randomUUID(), planId, { ...redes, weight: 6 }),
    ).rejects.toBeInstanceOf(SubjectValidationError);
    await expect(
      repository.createSubject(randomUUID(), planId, { ...redes, name: 'X', weight: 6 }),
    ).rejects.toThrow();
    await expect(
      repository.createSubject(randomUUID(), planId, { ...redes, name: 'Y', difficulty: 0 }),
    ).rejects.toThrow();
  });

  it('mantém os Tópicos na ordem de cadastro', async () => {
    const { subjects, subjectId, read } = await withSubject();
    const first = randomUUID();
    await subjects.createTopic(first, subjectId, 'OSI');
    await subjects.createTopic(first, subjectId, 'OSI');
    await subjects.createTopic(randomUUID(), subjectId, 'DNS');
    await subjects.createTopic(randomUUID(), subjectId, 'HTTP');

    expect((await read()).topics.map((t) => [t.name, t.status])).toEqual([
      ['OSI', 'pending'],
      ['DNS', 'pending'],
      ['HTTP', 'pending'],
    ]);
  });

  it('conclui, dispensa e reabre Tópicos', async () => {
    const { subjects, subjectId, read } = await withSubject();
    await subjects.createTopic(randomUUID(), subjectId, 'OSI');

    for (const status of ['completed', 'pending', 'dismissed', 'pending'] as const) {
      await subjects.setTopicStatus((await read()).topics[0], status);
      expect((await read()).topics[0].status).toBe(status);
    }

    await subjects.setTopicStatus((await read()).topics[0], 'completed');
    await expect(
      subjects.setTopicStatus((await read()).topics[0], 'dismissed'),
    ).rejects.toBeInstanceOf(SubjectValidationError);
  });

  it('desativar e reativar a Disciplina preserva os Tópicos', async () => {
    const { subjects, subjectId, read } = await withSubject();
    await subjects.createTopic(randomUUID(), subjectId, 'OSI');
    const before = await read();

    await subjects.setSubjectActive(before, false);
    const inactive = await read();
    expect(inactive).toMatchObject({ isActive: false, topics: before.topics });

    await subjects.setSubjectActive(inactive, true);
    expect(await read()).toMatchObject({ isActive: true, topics: before.topics });
  });

  it('edita e recusa versão desatualizada', async () => {
    const { subjects, subjectId, read } = await withSubject();
    await subjects.createTopic(randomUUID(), subjectId, 'OSI');
    const subject = await read();

    await subjects.updateSubject(subject, { name: 'Redes de Computadores', weight: 5, difficulty: 1 });
    await subjects.updateSubject(subject, { name: 'Redes de Computadores', weight: 5, difficulty: 1 });
    await expect(subjects.updateSubject(subject, redes)).rejects.toBeInstanceOf(
      StaleRecordError,
    );

    await subjects.renameTopic(subject.topics[0], 'Modelo OSI');
    await expect(subjects.setTopicStatus(subject.topics[0], 'completed')).rejects.toBeInstanceOf(
      StaleRecordError,
    );
    expect(await read()).toMatchObject({
      name: 'Redes de Computadores',
      weight: 5,
      difficulty: 1,
      topics: [{ name: 'Modelo OSI', status: 'pending' }],
    });
  });

  it('isola Disciplinas e Tópicos entre usuários', async () => {
    const owner = await withSubject();
    await owner.subjects.createTopic(randomUUID(), owner.subjectId, 'OSI');
    const subject = await owner.read();
    const other = await newUser();

    expect(await other.subjects.listByPlan(owner.planId)).toEqual([]);
    await expect(
      other.subjects.createSubject(randomUUID(), owner.planId, { ...redes, name: 'X' }),
    ).rejects.toThrow();
    await expect(other.subjects.createTopic(randomUUID(), owner.subjectId, 'X')).rejects.toThrow();
    await expect(other.subjects.setSubjectActive(subject, false)).rejects.toBeInstanceOf(
      RecordUnavailableError,
    );
    await expect(
      other.subjects.setTopicStatus(subject.topics[0], 'completed'),
    ).rejects.toBeInstanceOf(RecordUnavailableError);

    const forged = await other.client
      .from('subjects')
      .insert({ id: randomUUID(), plan_id: owner.planId, user_id: owner.userId, ...redes, name: 'Z' });
    expect(forged.error).not.toBeNull();

    expect(await owner.read()).toEqual(subject);
  });
});
