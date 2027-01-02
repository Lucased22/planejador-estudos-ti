// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseReviewRepository } from '@/infrastructure/supabase/review-repository';
import { createSupabaseSchedulingRepository } from '@/infrastructure/supabase/scheduling-repository';
import { createSupabaseSessionRepository } from '@/infrastructure/supabase/session-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { createPlanService } from '@/modules/plans/services/plan-service';
import {
  ReviewChangedError,
  ReviewValidationError,
  createReviewService,
} from '@/modules/reviews/services/review-service';
import { createSchedulingService } from '@/modules/scheduling/services/scheduling-service';
import { createSessionService } from '@/modules/study-sessions/services/session-service';
import type { SessionChanges } from '@/modules/study-sessions/types';
import {
  RecordUnavailableError,
  StaleRecordError,
  createSubjectService,
} from '@/modules/subjects/services/subject-service';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';
const TODAY = '2027-01-10';

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

async function setup() {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signUp({
    email: `revisoes-${randomUUID()}@exemplo.com`,
    password: 'senha-segura-123',
  });
  if (error) throw error;
  const plans = createPlanService(createSupabasePlanRepository(client));
  const subjects = createSubjectService(createSupabaseSubjectRepository(client));
  const schedule = createSchedulingService(createSupabaseSchedulingRepository(client), subjects);
  const sessions = createSessionService(createSupabaseSessionRepository(client), schedule);
  const reviews = createReviewService(createSupabaseReviewRepository(client), schedule);
  const { id: planId } = await plans.createFromModel(randomUUID(), {
    schema_version: 1,
    name: 'Plano',
    exam_date: null,
    subjects: [{ name: 'Redes', weight: 3, difficulty: 2, topics: ['OSI', 'DNS'] }],
  });
  const [subject] = await subjects.listByPlan(planId);
  const topic = async (index = 0) => (await subjects.listByPlan(planId))[0].topics[index];
  const complete = async (index = 0, completedOn = TODAY) =>
    reviews.completeTopic(planId, subject.id, await topic(index), {
      id: randomUUID(),
      completedOn,
    });
  const list = () => reviews.listPending(planId);
  const dates = async () => (await list()).map((r) => r.dueDate);
  const session = (changes: Partial<SessionChanges> = {}): SessionChanges => ({
    topicId: subject.topics[0].id,
    type: 'review',
    date: TODAY,
    minutes: 22,
    answered: null,
    correct: null,
    ...changes,
  });
  return { client, subjects, schedule, sessions, reviews, planId, subject, topic, complete, list, dates, session };
}

describe.skipIf(!SUPABASE_ANON_KEY)('Revisões (RF09, RN05, RN24, RNF07)', () => {
  it('concluir Tópico gera três Revisões e repetir não duplica', async () => {
    const { reviews, planId, subject, topic, dates } = await setup();
    const target = await topic();
    const completion = { id: randomUUID(), completedOn: TODAY };
    const run = () => reviews.completeTopic(planId, subject.id, target, completion);
    await Promise.all([run(), run()]);
    await run();
    expect((await topic()).status).toBe('completed');
    expect(await dates()).toEqual(['2027-01-11', '2027-01-17', '2027-02-09']);
    await expect(
      reviews.completeTopic(planId, subject.id, target, { ...completion, id: randomUUID() }),
    ).rejects.toBeInstanceOf(StaleRecordError);
  });

  it('adiar altera só a Revisão adiada e detecta conflito', async () => {
    const { reviews, complete, list, dates } = await setup();
    await complete();
    const [first] = await list();
    await expect(reviews.postpone(first, TODAY, TODAY)).rejects.toBeInstanceOf(
      ReviewValidationError,
    );
    await reviews.postpone(first, '2027-01-15', TODAY);
    await reviews.postpone(first, '2027-01-15', TODAY);
    expect(await dates()).toEqual(['2027-01-15', '2027-01-17', '2027-02-09']);
    await expect(reviews.postpone(first, '2027-01-20', TODAY)).rejects.toBeInstanceOf(
      ReviewChangedError,
    );
    await expect(reviews.dismiss(first)).rejects.toBeInstanceOf(ReviewChangedError);
  });

  it('concluir Revisão grava uma única Sessão com o tempo real', async () => {
    const { reviews, sessions, planId, complete, list, session, subject } = await setup();
    await complete();
    const [first] = await list();
    expect(await reviews.loadForCompletion(planId, first.id)).toMatchObject({
      review: first,
      minutes: 30,
    });
    const id = randomUUID();
    await reviews.complete(first, id, session(), TODAY);
    await reviews.complete(first, id, session(), TODAY);
    await expect(reviews.complete(first, randomUUID(), session(), TODAY)).rejects.toBeInstanceOf(
      ReviewChangedError,
    );
    expect(await sessions.listByPlan(planId)).toMatchObject([
      { id, subjectId: subject.id, topicId: first.topicId, type: 'review', minutes: 22 },
    ]);
    expect(await list()).toHaveLength(2);
    expect(await reviews.loadForCompletion(planId, first.id)).toBeNull();
  });

  it('dispensar tira da lista sem apagar', async () => {
    const { client, reviews, complete, list } = await setup();
    await complete();
    const [first] = await list();
    await reviews.dismiss(first);
    await reviews.dismiss(first);
    expect(await list()).toHaveLength(2);
    const { data } = await client.from('reviews').select('status').eq('id', first.id).single();
    expect(data?.status).toBe('dismissed');
  });

  it('reabrir dispensa as pendentes e concluir de novo gera outro conjunto', async () => {
    const { client, subjects, reviews, topic, complete, list, dates, session } = await setup();
    await complete();
    await complete(1);
    const [first] = (await list()).filter((r) => r.intervalDays === 1);
    await reviews.complete(first, randomUUID(), session(), TODAY);
    const done = await topic();
    await subjects.setTopicStatus(done, 'pending');
    await subjects.setTopicStatus(done, 'pending');
    expect((await list()).every((r) => r.topicId !== done.id)).toBe(true);
    const { data } = await client
      .from('reviews')
      .select('status')
      .eq('topic_id', done.id)
      .order('interval_days');
    expect(data?.map((r) => r.status)).toEqual(['completed', 'dismissed', 'dismissed']);

    await complete(0, '2027-03-01');
    expect((await dates()).slice(-3)).toEqual(['2027-03-02', '2027-03-08', '2027-03-31']);
  });

  it('intervalos editados valem para novas Conclusões', async () => {
    const { reviews, schedule, planId, complete, dates, list } = await setup();
    const initial = await reviews.loadSettings(planId);
    expect(initial).toEqual({ intervals: [1, 7, 30], version: null });
    await complete();
    await reviews.saveSettings(planId, [14, 3], initial.version);
    await reviews.saveSettings(planId, [3, 14], initial.version);
    await expect(reviews.saveSettings(planId, [5], null)).rejects.toBeInstanceOf(
      ReviewChangedError,
    );
    await expect(reviews.saveSettings(planId, [], 1)).rejects.toBeInstanceOf(ReviewValidationError);
    await complete(1);
    expect(await dates()).toEqual(['2027-01-11', '2027-01-13', '2027-01-17', '2027-01-24', '2027-02-09']);

    await schedule.generateCycle(
      planId,
      { minutes: [80, 0, 0, 0, 0, 0, 0], blockMinutes: 40, reviewMinutes: 15 },
      null,
    );
    expect((await reviews.loadForCompletion(planId, (await list())[0].id))?.minutes).toBe(15);
  });

  it('um usuário não vê nem altera Revisões de outro', async () => {
    const owner = await setup();
    const other = await setup();
    await owner.complete();
    const [first] = await owner.list();
    expect(await other.reviews.listPending(owner.planId)).toEqual([]);
    await expect(other.reviews.dismiss(first)).rejects.toThrow();
    await expect(other.reviews.postpone(first, '2027-02-01', TODAY)).rejects.toThrow();
    await expect(
      other.reviews.complete(first, randomUUID(), owner.session(), TODAY),
    ).rejects.toThrow();
    await expect(other.reviews.saveSettings(owner.planId, [2], null)).rejects.toThrow();
    await expect(
      other.reviews.completeTopic(owner.planId, owner.subject.id, await owner.topic(1), {
        id: randomUUID(),
        completedOn: TODAY,
      }),
    ).rejects.toBeInstanceOf(RecordUnavailableError);
    expect(await owner.list()).toHaveLength(3);
  });
});
