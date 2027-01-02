// @vitest-environment node
import { sql } from './security-fixture';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseSchedulingRepository } from '@/infrastructure/supabase/scheduling-repository';
import { createSupabaseSessionRepository } from '@/infrastructure/supabase/session-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { createSupabaseTimerRepository } from '@/infrastructure/supabase/timer-repository';
import { createPlanService } from '@/modules/plans/services/plan-service';
import { createSchedulingService } from '@/modules/scheduling/services/scheduling-service';
import type { CycleBlock } from '@/modules/scheduling/types';
import { createSessionService } from '@/modules/study-sessions/services/session-service';
import { createTimerService } from '@/modules/study-sessions/services/timer-service';
import {
  DuplicateSubjectError,
  StaleRecordError,
  createSubjectService,
} from '@/modules/subjects/services/subject-service';
import type { SubjectChanges } from '@/modules/subjects/types';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';
const TODAY = '2026-01-10';
const availability = (monday: number) => ({
  minutes: [monday, 0, 0, 0, 0, 0, 0],
  blockMinutes: 40,
  reviewMinutes: 30,
});

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

async function setup(withCycle = true) {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signUp({
    email: `recalculo-${randomUUID()}@exemplo.com`,
    password: 'senha-segura-123',
  });
  if (error) throw error;
  const subjects = createSubjectService(createSupabaseSubjectRepository(client));
  const schedule = createSchedulingService(createSupabaseSchedulingRepository(client), subjects);
  const sessions = createSessionService(createSupabaseSessionRepository(client), schedule);
  const timer = createTimerService(createSupabaseTimerRepository(client), schedule, subjects);
  const { id: planId } = await createPlanService(createSupabasePlanRepository(client)).createFromModel(
    randomUUID(),
    {
      schema_version: 1,
      name: 'Plano',
      exam_date: null,
      subjects: [
        { name: 'Redes', weight: 3, difficulty: 2, topics: ['OSI'] },
        { name: 'SQL', weight: 3, difficulty: 2, topics: ['Join'] },
      ],
    },
  );
  if (withCycle) await schedule.generateCycle(planId, availability(320), null);
  const list = () => subjects.listByPlan(planId);
  const [first, second] = await list();
  const blocks = async () => (await schedule.load(planId)).round!.blocks;
  const record = (block: CycleBlock, minutes = 40) =>
    sessions.record(
      randomUUID(),
      planId,
      {
        subjectId: block.subjectId,
        topicId: null,
        type: 'theory',
        date: TODAY,
        minutes,
        answered: null,
        correct: null,
      },
      { ...block, keepRemainder: minutes < 40 },
      TODAY,
    );
  const preview = (changes: SubjectChanges, subject = second) =>
    schedule.previewSubjectChange(planId, subject, changes);
  const rows = async (table: string) =>
    (await client.from(table).select('*').eq('plan_id', planId).order('id')).data!;
  return { subjects, schedule, timer, planId, list, first, second, blocks, record, preview, rows };
}

describe.skipIf(!SUPABASE_ANON_KEY)('Recálculo do Ciclo (RF10, RN07, RN10, RN12, RN25)', () => {
  it('a prévia não grava; a confirmação grava a Disciplina e os Blocos uma só vez', async () => {
    const { schedule, preview, blocks, list, second } = await setup();
    const before = await blocks();
    const change = (await preview({ weight: 1 }))!;
    expect(change.comparison).toContainEqual({ subjectId: second.id, before: 4, after: 2 });
    expect(await blocks()).toEqual(before);

    await schedule.confirmSubjectChange(change);
    const after = await blocks();
    expect(after.filter((b) => b.subjectId === second.id)).toHaveLength(2);
    expect((await list())[1].weight).toBe(1);

    await schedule.confirmSubjectChange(change);
    expect(await blocks()).toEqual(after);
  });

  it('preserva Sessões, Blocos concluídos, Voltas anteriores e Blocos em andamento', async () => {
    const { schedule, preview, blocks, record, rows, first } = await setup();
    for (const block of await blocks()) await record(block);
    const [done, partial] = await blocks();
    await record(done);
    await record(partial, 25);
    const sessions = await rows('study_sessions');
    const history = (await rows('cycle_items')).filter(
      (row) => row.status === 'completed' || row.id === partial.id,
    );

    await schedule.confirmSubjectChange((await preview({ isActive: false }))!);

    expect(await rows('study_sessions')).toEqual(sessions);
    const items = await rows('cycle_items');
    expect(items.filter((row) => history.some((h) => h.id === row.id))).toEqual(history);
    const current = await blocks();
    expect(current).toHaveLength(8);
    expect(current.slice(2).every((b) => b.subjectId === first.id)).toBe(true);
  });

  it('mantém o Bloco do Cronômetro', async () => {
    const { schedule, timer, planId, preview, blocks } = await setup();
    const [block] = await blocks();
    await timer.start(randomUUID(), planId, block.id);
    await schedule.confirmSubjectChange((await preview({ weight: 5 }))!);
    expect((await blocks())[0]).toEqual(block);
    expect((await timer.load())!.blockId).toBe(block.id);
  });

  it('recusa a prévia desatualizada e desfaz tudo em caso de erro', async () => {
    const { schedule, subjects, preview, blocks, record, list, first } = await setup();
    await expect(preview({ name: 'redes', weight: 1 })).rejects.toBeInstanceOf(DuplicateSubjectError);
    const duplicate = (await preview({ name: 'Outra', weight: 1 }))!;
    duplicate.subject.name = 'redes';
    const before = await blocks();
    await expect(schedule.confirmSubjectChange(duplicate)).rejects.toBeInstanceOf(
      DuplicateSubjectError,
    );
    expect(await blocks()).toEqual(before);

    const stale = (await preview({ weight: 1 }))!;
    await record(before[0]);
    await expect(schedule.confirmSubjectChange(stale)).rejects.toBeInstanceOf(StaleRecordError);

    const other = (await preview({ weight: 1 }))!;
    await subjects.updateSubject(first, { name: 'Redes II', weight: 2, difficulty: 3 });
    await expect(schedule.confirmSubjectChange(other)).rejects.toBeInstanceOf(StaleRecordError);
    expect((await list())[1].weight).toBe(3);
  });

  it('dispensa a prévia sem Ciclo, sem mudança de Prioridade ou sem Disciplina ativa', async () => {
    expect(await (await setup(false)).preview({ weight: 1 })).toBeNull();
    const { preview, first } = await setup();
    expect(await preview({ weight: 2, difficulty: 3 })).toBeNull();
    sql(`update public.subjects set is_active = false where id = '${first.id}'`);
    expect(await preview({ isActive: false })).toBeNull();
  });

  it('mudar a Disponibilidade só afeta o tamanho da próxima Volta', async () => {
    const { schedule, planId, blocks, record } = await setup();
    const before = await blocks();
    await schedule.saveAvailability(planId, availability(160), 1);
    expect((await schedule.loadCurrent(planId)).round!.blocks).toEqual(before);
    for (const block of before) await record(block);
    expect(await blocks()).toHaveLength(4);
  });
});
