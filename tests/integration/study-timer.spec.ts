// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseSchedulingRepository } from '@/infrastructure/supabase/scheduling-repository';
import { createSupabaseSessionRepository } from '@/infrastructure/supabase/session-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { createSupabaseTimerRepository } from '@/infrastructure/supabase/timer-repository';
import { createPlanService } from '@/modules/plans/services/plan-service';
import { createSchedulingService } from '@/modules/scheduling/services/scheduling-service';
import {
  BlockChangedError,
  SessionValidationError,
  createSessionService,
} from '@/modules/study-sessions/services/session-service';
import {
  TimerChangedError,
  TimerExistsError,
  TimerGoneError,
  createTimerService,
} from '@/modules/study-sessions/services/timer-service';
import type { SessionChanges } from '@/modules/study-sessions/types';
import { createSubjectService } from '@/modules/subjects/services/subject-service';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';
const PASSWORD = 'senha-segura-123';
const TODAY = '2027-01-10';

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

const newClient = () =>
  createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

function device(client: SupabaseClient) {
  const subjects = createSubjectService(createSupabaseSubjectRepository(client));
  const schedule = createSchedulingService(createSupabaseSchedulingRepository(client), subjects);
  return {
    subjects,
    schedule,
    plans: createPlanService(createSupabasePlanRepository(client)),
    sessions: createSessionService(createSupabaseSessionRepository(client), schedule),
    timer: createTimerService(createSupabaseTimerRepository(client), schedule, subjects),
  };
}

const input = (changes: Partial<SessionChanges> = {}): SessionChanges => ({
  topicId: null,
  type: 'theory',
  date: TODAY,
  minutes: 25,
  answered: null,
  correct: null,
  ...changes,
});

async function setup() {
  const client = newClient();
  const email = `cronometro-${randomUUID()}@exemplo.com`;
  const { error } = await client.auth.signUp({ email, password: PASSWORD });
  if (error) throw error;
  const first = device(client);
  const { id: planId } = await first.plans.createFromModel(randomUUID(), {
    schema_version: 1,
    name: 'Plano',
    exam_date: null,
    subjects: [
      { name: 'Redes', weight: 3, difficulty: 2, topics: ['OSI'] },
      { name: 'SQL', weight: 3, difficulty: 2, topics: ['Join'] },
    ],
  });
  await first.schedule.generateCycle(
    planId,
    { minutes: [80, 0, 0, 0, 0, 0, 0], blockMinutes: 40, reviewMinutes: 30 },
    null,
  );
  const round = async () => (await first.schedule.load(planId)).round!;
  const blocks = (await round()).blocks;
  const otherDevice = async () => {
    const other = newClient();
    const result = await other.auth.signInWithPassword({ email, password: PASSWORD });
    if (result.error) throw result.error;
    return device(other);
  };
  const start = async () => {
    await first.timer.start(randomUUID(), planId, blocks[0].id);
    return (await first.timer.load())!;
  };
  const paused = async () => {
    await first.timer.pause(await start());
    return (await first.timer.load())!;
  };
  const link = (keepRemainder = false) => ({ ...blocks[0], keepRemainder });
  const history = () => first.sessions.listByPlan(planId);
  return { ...first, planId, round, blocks, otherDevice, start, paused, link, history };
}

describe.skipIf(!SUPABASE_ANON_KEY)('Cronômetro (RF07, RN06, RN09, RN23, RNF07)', () => {
  it('só permite um Cronômetro ativo por usuário', async () => {
    const { timer, planId, blocks, otherDevice } = await setup();
    const other = await otherDevice();
    const ids = [randomUUID(), randomUUID()];
    const results = await Promise.allSettled([
      timer.start(ids[0], planId, blocks[0].id),
      other.timer.start(ids[1], planId, blocks[0].id),
    ]);
    const winner = results[0].status === 'fulfilled' ? 0 : 1;
    expect(results[1 - winner]).toMatchObject({ status: 'rejected' });
    expect((results[1 - winner] as PromiseRejectedResult).reason).toBeInstanceOf(TimerExistsError);
    await timer.start(ids[winner], planId, blocks[0].id);
    expect(await timer.load()).toMatchObject({
      id: ids[winner],
      planId,
      blockId: blocks[0].id,
      subjectId: blocks[0].subjectId,
      blockMinutes: 40,
    });
  });

  it('iniciado em um dispositivo, é retomado e finalizado em outro', async () => {
    const { timer, start, otherDevice, link, history, round } = await setup();
    const running = await start();
    expect(running.startedAt).not.toBeNull();
    await timer.pause(running);
    await timer.pause(running);

    const other = await otherDevice();
    const paused = (await other.timer.load())!;
    expect(paused).toMatchObject({ id: running.id, startedAt: null });
    await other.timer.resume(paused);
    const resumed = (await other.timer.load())!;
    expect(resumed.startedAt).not.toBeNull();
    await expect(timer.resume({ ...paused, version: 99 })).resolves.toBeUndefined();

    await other.timer.pause(resumed);
    await expect(timer.resume(paused)).rejects.toBeInstanceOf(TimerChangedError);
    const ready = (await other.timer.load())!;
    await other.timer.finish(ready, input({ minutes: 43 }), link(), TODAY);

    expect(await timer.load()).toBeNull();
    expect(await history()).toMatchObject([{ id: running.id, minutes: 43, blockId: link().id }]);
    expect((await round()).blocks[0].status).toBe('completed');
  });

  it('Sessão parcial mantém o restante e repetir a finalização não duplica', async () => {
    const { timer, paused, link, history, round } = await setup();
    const ready = await paused();
    await Promise.all([
      timer.finish(ready, input(), link(true), TODAY),
      timer.finish(ready, input(), link(true), TODAY),
    ]);
    await timer.finish(ready, input(), link(true), TODAY);
    expect(await history()).toMatchObject([{ minutes: 25 }]);
    expect((await round()).blocks[0]).toMatchObject({ minutes: 15, status: 'pending' });
  });

  it('Sessão parcial pode encerrar o Bloco', async () => {
    const { timer, paused, link, history, round } = await setup();
    await timer.finish(await paused(), input(), link(false), TODAY);
    expect(await history()).toMatchObject([{ minutes: 25 }]);
    expect((await round()).blocks[0].status).toBe('completed');
  });

  it('falha na finalização preserva o Cronômetro', async () => {
    const { timer, paused, link, round, schedule, planId, blocks } = await setup();
    const ready = await paused();
    expect((await timer.loadContext(ready)).timedBlock?.block.id).toBe(blocks[0].id);
    await expect(timer.finish(ready, input({ minutes: 0 }), link(), TODAY)).rejects.toBeInstanceOf(
      SessionValidationError,
    );
    await schedule.reorderBlocks(planId, 1, [blocks[1], blocks[0]]);
    await expect(timer.finish(ready, input(), link(), TODAY)).rejects.toBeInstanceOf(
      BlockChangedError,
    );
    expect(await timer.load()).toMatchObject({ id: ready.id });
    await expect(timer.finish(ready, input(), null, TODAY)).rejects.toBeInstanceOf(
      BlockChangedError,
    );

    const moved = (await timer.loadContext(ready)).timedBlock!.block;
    expect(moved.id).toBe(blocks[0].id);
    await timer.finish(ready, input(), { ...moved, keepRemainder: true }, TODAY);
    expect((await round()).blocks[0]).toMatchObject({ id: moved.id, minutes: 15 });
    await expect(timer.finish(ready, input({ minutes: 30 }), null, TODAY)).rejects.toBeInstanceOf(
      TimerGoneError,
    );
  });

  it('se o Bloco já foi concluído, grava sem alterar o Ciclo', async () => {
    const { timer, sessions, paused, link, history, round, planId } = await setup();
    const ready = await paused();
    await sessions.record(
      randomUUID(),
      planId,
      { ...input({ minutes: 40 }), subjectId: ready.subjectId },
      link(),
      TODAY,
    );
    expect((await timer.loadContext(ready)).timedBlock).toBeNull();
    const before = await round();
    await timer.finish(ready, input(), null, TODAY);
    expect((await history())[0]).toMatchObject({ minutes: 25, blockId: null });
    expect(await round()).toEqual(before);
  });

  it('descarta sem gravar e recusa finalizar um Cronômetro descartado', async () => {
    const { timer, paused, link, history } = await setup();
    const ready = await paused();
    await timer.discard(ready);
    await timer.discard(ready);
    await expect(timer.finish(ready, input(), link(), TODAY)).rejects.toBeInstanceOf(
      TimerGoneError,
    );
    await expect(timer.resume(ready)).rejects.toBeInstanceOf(TimerGoneError);
    expect(await history()).toEqual([]);
  });

  it('não finaliza um Cronômetro em andamento nem inicia fora do próximo Bloco', async () => {
    const { timer, start, link, planId, blocks } = await setup();
    await expect(timer.start(randomUUID(), planId, blocks[1].id)).rejects.toBeInstanceOf(
      BlockChangedError,
    );
    await expect(timer.finish(await start(), input(), link(), TODAY)).rejects.toBeInstanceOf(
      TimerChangedError,
    );
  });

  it('um usuário não vê nem altera o Cronômetro de outro', async () => {
    const owner = await setup();
    const other = await setup();
    const ready = await owner.paused();
    expect(await other.timer.load()).toBeNull();
    await expect(other.timer.resume(ready)).rejects.toBeInstanceOf(TimerGoneError);
    await expect(other.timer.finish(ready, input(), null, TODAY)).rejects.toBeInstanceOf(
      TimerGoneError,
    );
    await other.timer.discard(ready);
    await expect(other.timer.start(randomUUID(), owner.planId, owner.blocks[0].id)).rejects.toThrow();
    expect(await owner.timer.load()).toMatchObject({ id: ready.id, startedAt: null });
  });
});
