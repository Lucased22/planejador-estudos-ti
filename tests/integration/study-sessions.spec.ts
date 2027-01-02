// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseSchedulingRepository } from '@/infrastructure/supabase/scheduling-repository';
import { createSupabaseSessionRepository } from '@/infrastructure/supabase/session-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { createPlanService } from '@/modules/plans/services/plan-service';
import { createSchedulingService } from '@/modules/scheduling/services/scheduling-service';
import {
  BlockChangedError,
  SessionValidationError,
  createSessionService,
} from '@/modules/study-sessions/services/session-service';
import type { SessionInput } from '@/modules/study-sessions/types';
import { createSubjectService } from '@/modules/subjects/services/subject-service';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

const TODAY = '2027-01-10';

async function newPlan() {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signUp({
    email: `sessoes-${randomUUID()}@exemplo.com`,
    password: 'senha-segura-123',
  });
  if (error) throw error;
  const plans = createPlanService(createSupabasePlanRepository(client));
  const subjects = createSubjectService(createSupabaseSubjectRepository(client));
  const schedule = createSchedulingService(createSupabaseSchedulingRepository(client), subjects);
  const repository = createSupabaseSessionRepository(client);
  const sessions = createSessionService(repository, schedule);

  const { id: planId } = await plans.createFromModel(randomUUID(), {
    schema_version: 1,
    name: 'Plano',
    exam_date: null,
    subjects: [
      { name: 'Redes', weight: 3, difficulty: 2, topics: ['OSI'] },
      { name: 'SQL', weight: 3, difficulty: 2, topics: ['Join'] },
    ],
  });
  await schedule.generateCycle(
    planId,
    { minutes: [80, 0, 0, 0, 0, 0, 0], blockMinutes: 40, reviewMinutes: 30 },
    null,
  );
  const [first, second] = await subjects.listByPlan(planId);
  const round = async () => (await schedule.load(planId)).round!;
  const blocks = (await round()).blocks;
  const input = (changes: Partial<SessionInput> = {}): SessionInput => ({
    subjectId: first.id,
    topicId: first.topics[0].id,
    type: 'theory',
    date: TODAY,
    minutes: 40,
    answered: null,
    correct: null,
    ...changes,
  });
  const link = (index = 0, keepRemainder = false) => ({ ...blocks[index], keepRemainder });
  const record = (
    changes: Partial<SessionInput> = {},
    block: ReturnType<typeof link> | null = null,
    id: string = randomUUID(),
  ) => sessions.record(id, planId, input(changes), block, TODAY);
  const history = () => sessions.listByPlan(planId);
  return { schedule, repository, sessions, planId, first, second, round, blocks, input, link, record, history };
}

describe.skipIf(!SUPABASE_ANON_KEY)('Sessões de estudo (RF07, RF08, RF11, RN06, RN09, RNF07)', () => {
  it('lista o histórico do mais recente e não mexe no Ciclo sem Bloco', async () => {
    const { record, history, round, blocks, input } = await newPlan();
    await record({ date: '2027-01-08', topicId: null });
    await record({ type: 'questions', answered: 20, correct: 15 });

    const list = await history();
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      ...input({ type: 'questions', answered: 20, correct: 15 }),
      blockId: null,
    });
    expect(list[1]).toMatchObject({ date: '2027-01-08', topicId: null, answered: null });
    expect((await round()).blocks).toEqual(blocks);
  });

  it('repetir a gravação não duplica a Sessão nem avança o Ciclo duas vezes', async () => {
    const { record, history, round, link } = await newPlan();
    const id = randomUUID();
    await Promise.all([
      record({ minutes: 25 }, link(0, true), id),
      record({ minutes: 25 }, link(0, true), id),
    ]);
    await record({ minutes: 25 }, link(0, true), id);

    expect(await history()).toHaveLength(1);
    expect((await round()).blocks[0]).toMatchObject({ minutes: 15, status: 'pending' });
  });

  it('Sessão parcial mantém o restante ou encerra o Bloco, gravando o tempo real', async () => {
    const { record, history, round, link, blocks } = await newPlan();
    await record({ minutes: 25 }, link(0, true));
    const [kept] = (await round()).blocks;
    expect(kept).toMatchObject({ id: blocks[0].id, minutes: 15, status: 'pending' });

    await record({ minutes: 10 }, { ...kept, keepRemainder: false });
    expect((await round()).blocks[0].status).toBe('completed');
    expect((await history()).map((s) => [s.minutes, s.blockId])).toEqual([
      [10, blocks[0].id],
      [25, blocks[0].id],
    ]);
  });

  it('reordenar o Ciclo não altera o histórico (RN07)', async () => {
    const { schedule, planId, record, history, round, link } = await newPlan();
    await record({ minutes: 25 }, link(0, true));
    const before = await history();
    const { number, blocks } = await round();
    await schedule.reorderBlocks(planId, number, [blocks[1], blocks[0]]);
    expect((await round()).blocks[0].id).toBe(blocks[1].id);
    expect(await history()).toEqual(before);
  });

  it('concluir o último Bloco gera a próxima Volta', async () => {
    const { record, round, link, second } = await newPlan();
    await record({}, link(0));
    await record({ subjectId: second.id, topicId: null, minutes: 60 }, link(1));
    const next = await round();
    expect(next.number).toBe(2);
    expect(next.blocks.every((b) => b.status === 'pending')).toBe(true);
  });

  it('só aceita o Bloco atual e na versão lida', async () => {
    const { record, history, link, second } = await newPlan();
    await expect(record({ subjectId: second.id, topicId: null }, link(1))).rejects.toBeInstanceOf(
      BlockChangedError,
    );
    await record({ minutes: 10 }, link(0, true));
    await expect(record({}, link(0))).rejects.toBeInstanceOf(BlockChangedError);
    expect(await history()).toHaveLength(1);
  });

  it('recusa corretas acima do total e Tópico de outra Disciplina', async () => {
    const { record, repository, planId, input, second, history } = await newPlan();
    await expect(record({ answered: 5, correct: 6 })).rejects.toBeInstanceOf(SessionValidationError);
    await expect(
      repository.record(randomUUID(), planId, input({ answered: 5, correct: 6 }), null),
    ).rejects.toThrow();
    await expect(record({ topicId: second.topics[0].id })).rejects.toThrow();
    expect(await history()).toEqual([]);
  });

  it('um usuário não vê nem grava Sessões de outro', async () => {
    const owner = await newPlan();
    const other = await newPlan();
    const id = randomUUID();
    await owner.record({}, null, id);

    expect(await other.sessions.listByPlan(owner.planId)).toEqual([]);
    await expect(
      other.sessions.record(randomUUID(), owner.planId, owner.input(), null, TODAY),
    ).rejects.toThrow();
    await expect(other.record({ subjectId: owner.first.id, topicId: null })).rejects.toThrow();
    await expect(other.record({}, null, id)).rejects.toThrow();
    expect(await owner.history()).toHaveLength(1);
  });
});
