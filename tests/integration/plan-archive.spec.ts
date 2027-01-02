// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseReviewRepository } from '@/infrastructure/supabase/review-repository';
import { createSupabaseSchedulingRepository } from '@/infrastructure/supabase/scheduling-repository';
import { createSupabaseSessionRepository } from '@/infrastructure/supabase/session-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { createSupabaseTimerRepository } from '@/infrastructure/supabase/timer-repository';
import { createArchivedPlanService } from '@/modules/plans/services/archived-plan-service';
import {
  PlanConflictError,
  PlanHasTimerError,
  PlanUnavailableError,
  PlanValidationError,
  createPlanService,
} from '@/modules/plans/services/plan-service';
import { createReviewService } from '@/modules/reviews/services/review-service';
import { createSchedulingService } from '@/modules/scheduling/services/scheduling-service';
import { createSessionService } from '@/modules/study-sessions/services/session-service';
import { createTimerService } from '@/modules/study-sessions/services/timer-service';
import { createSubjectService } from '@/modules/subjects/services/subject-service';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';
const TODAY = '2026-12-16';
const TABLES = [
  'subjects',
  'topics',
  'weekly_availability',
  'cycle_items',
  'study_sessions',
  'review_settings',
  'topic_completions',
  'reviews',
];

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

async function newUser() {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signUp({
    email: `arquivo-${randomUUID()}@exemplo.com`,
    password: 'senha-segura-123',
  });
  if (error) throw error;
  const repository = createSupabasePlanRepository(client);
  const plans = createPlanService(repository);
  const subjects = createSubjectService(createSupabaseSubjectRepository(client));
  const schedule = createSchedulingService(createSupabaseSchedulingRepository(client), subjects);
  const sessions = createSessionService(createSupabaseSessionRepository(client), schedule);
  const reviews = createReviewService(createSupabaseReviewRepository(client), schedule);
  const timer = createTimerService(createSupabaseTimerRepository(client), schedule, subjects);
  const history = createArchivedPlanService({ plans, subjects, sessions, reviews });
  const counts = () =>
    Promise.all(
      TABLES.map(async (table) => {
        const { count, error: failure } = await client
          .from(table)
          .select('*', { count: 'exact', head: true });
        if (failure) throw failure;
        return count!;
      }),
    );
  return { client, repository, plans, subjects, schedule, sessions, reviews, timer, history, counts };
}

async function fullPlan(user: Awaited<ReturnType<typeof newUser>>, name = 'ANPD TI') {
  const plan = await user.plans.createFromModel(randomUUID(), {
    schema_version: 1,
    name,
    exam_date: null,
    subjects: [{ name: 'Redes', weight: 3, difficulty: 2, topics: ['OSI', 'TCP'] }],
  });
  await user.schedule.generateCycle(
    plan.id,
    { minutes: [120, 0, 0, 0, 0, 0, 0], blockMinutes: 40, reviewMinutes: 30 },
    null,
  );
  const [subject] = await user.subjects.listByPlan(plan.id);
  const [block] = (await user.schedule.load(plan.id)).round!.blocks;
  const changes = {
    topicId: subject.topics[0].id,
    type: 'theory' as const,
    date: TODAY,
    minutes: 40,
    answered: null,
    correct: null,
  };
  await user.sessions.record(
    randomUUID(),
    plan.id,
    { ...changes, subjectId: subject.id },
    { ...block, keepRemainder: false },
    TODAY,
  );
  await user.reviews.saveSettings(plan.id, [1, 7], null);
  await user.reviews.completeTopic(plan.id, subject.id, subject.topics[0], {
    id: randomUUID(),
    completedOn: '2026-12-10',
  });
  const [review] = await user.reviews.listPending(plan.id);
  await user.reviews.complete(review, randomUUID(), { ...changes, type: 'review' }, TODAY);
  return plan;
}

describe.skipIf(!SUPABASE_ANON_KEY)('Arquivamento e exclusão de Planos (RF02, RN07, RN17, RN27)', () => {
  it('arquiva preservando o histórico consultável e deixa o usuário sem Plano ativo', async () => {
    const user = await newUser();
    const plan = await fullPlan(user);
    const other = await user.plans.create(randomUUID(), { name: 'Outro', examDate: null });
    const before = await user.counts();
    expect(await user.history.load(plan.id)).toBeNull();

    await user.plans.archive(plan);
    await user.plans.archive(plan);

    expect(await user.plans.list()).toEqual([other]);
    expect(await user.counts()).toEqual(before);
    const data = (await user.history.load(plan.id))!;
    expect(data.plan).toMatchObject({ id: plan.id, isActive: false });
    expect(data.sessions).toHaveLength(2);
    expect(data.reviews).toHaveLength(1);
    expect(data.subjects[0].topics).toHaveLength(2);
    await expect(user.sessions.remove(data.sessions[0])).rejects.toThrow();
  });

  it('recusa arquivar versão desatualizada ou Plano com Cronômetro', async () => {
    const user = await newUser();
    const plan = await fullPlan(user);
    const edited = await user.plans.update(plan, { name: 'Novo', examDate: null });
    await expect(user.plans.archive(plan)).rejects.toBeInstanceOf(PlanConflictError);

    const next = (await user.schedule.load(plan.id)).round!.blocks[1];
    await user.timer.start(randomUUID(), plan.id, next.id);
    await expect(user.plans.archive(edited)).rejects.toBeInstanceOf(PlanHasTimerError);
    expect(await user.plans.listArchived()).toEqual([]);
  });

  it('exclui só Plano arquivado, com o nome exato, e remove tudo que pertence a ele', async () => {
    const user = await newUser();
    const plan = await fullPlan(user);
    await expect(user.repository.remove(plan.id, plan.name)).rejects.toBeInstanceOf(
      PlanUnavailableError,
    );
    await user.plans.archive(plan);
    await expect(user.plans.remove(plan, 'anpd ti')).rejects.toBeInstanceOf(PlanValidationError);
    await expect(user.repository.remove(plan.id, 'ANPD')).rejects.toBeInstanceOf(
      PlanValidationError,
    );
    expect((await user.counts()).every((count) => count > 0)).toBe(true);

    await user.plans.remove(plan, 'ANPD TI');
    await user.plans.remove(plan, 'ANPD TI');
    expect(await user.plans.listArchived()).toEqual([]);
    expect(await user.counts()).toEqual(TABLES.map(() => 0));
  });

  it('preserva os outros Planos e impede ações de outro usuário', async () => {
    const user = await newUser();
    const intruder = await newUser();
    const plan = await fullPlan(user);
    await fullPlan(user, 'Mantido');
    const half = (await user.counts()).map((count) => count / 2);

    await expect(intruder.plans.archive(plan)).rejects.toBeInstanceOf(PlanUnavailableError);
    await user.plans.archive(plan);
    expect(await intruder.history.load(plan.id)).toBeNull();
    await intruder.plans.remove(plan, plan.name);
    expect(await user.plans.listArchived()).toHaveLength(1);

    await user.plans.remove(plan, plan.name);
    expect(await user.counts()).toEqual(half);
  });
});
