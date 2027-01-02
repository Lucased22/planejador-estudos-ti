// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseReviewRepository } from '@/infrastructure/supabase/review-repository';
import { createSupabaseSchedulingRepository } from '@/infrastructure/supabase/scheduling-repository';
import { createSupabaseSessionRepository } from '@/infrastructure/supabase/session-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { computeDashboard } from '@/modules/dashboard/services/dashboard-metrics';
import { createDashboardService } from '@/modules/dashboard/services/dashboard-service';
import { createPlanService } from '@/modules/plans/services/plan-service';
import { createReviewService } from '@/modules/reviews/services/review-service';
import { createSchedulingService } from '@/modules/scheduling/services/scheduling-service';
import { createSessionService } from '@/modules/study-sessions/services/session-service';
import { createSubjectService } from '@/modules/subjects/services/subject-service';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

describe.skipIf(!SUPABASE_ANON_KEY)('Painel (RF11, RF12, RN06)', () => {
  it('lê o Plano ativo e reflete edições e exclusões de Sessões', async () => {
    const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await client.auth.signUp({
      email: `painel-${randomUUID()}@exemplo.com`,
      password: 'senha-segura-123',
    });
    if (error) throw error;
    const plans = createPlanService(createSupabasePlanRepository(client));
    const subjects = createSubjectService(createSupabaseSubjectRepository(client));
    const schedule = createSchedulingService(createSupabaseSchedulingRepository(client), subjects);
    const sessions = createSessionService(createSupabaseSessionRepository(client), schedule);
    const reviews = createReviewService(createSupabaseReviewRepository(client), schedule);
    const dashboard = createDashboardService({ plans, subjects, sessions, reviews, schedule });
    const metrics = async () => {
      const data = (await dashboard.load())!;
      return computeDashboard({
        ...data,
        subjectIds: data.subjects.map((s) => s.id),
        now: new Date('2026-12-16T12:00:00Z'),
        timezone: 'UTC',
        period: 'week',
      });
    };

    expect(await dashboard.load()).toBeNull();
    const { id } = await plans.createFromModel(randomUUID(), {
      schema_version: 1,
      name: 'Plano',
      exam_date: null,
      subjects: [{ name: 'Redes', weight: 3, difficulty: 2, topics: ['OSI'] }],
    });
    await schedule.generateCycle(
      id,
      { minutes: [80, 0, 0, 0, 0, 0, 0], blockMinutes: 40, reviewMinutes: 30 },
      null,
    );
    expect((await metrics()).week).toMatchObject({ minutes: 0, goal: 80 });

    const [subject] = await subjects.listByPlan(id);
    const [block] = (await schedule.load(id)).round!.blocks;
    const today = '2026-12-16';
    const changes = {
      topicId: null,
      type: 'theory' as const,
      date: today,
      minutes: 25,
      answered: null,
      correct: null,
    };
    await sessions.record(
      randomUUID(),
      id,
      { ...changes, subjectId: subject.id },
      { ...block, keepRemainder: false },
      today,
    );
    await reviews.completeTopic(id, subject.id, subject.topics[0], {
      id: randomUUID(),
      completedOn: '2026-12-14',
    });
    expect(await metrics()).toMatchObject({
      week: { minutes: 25 },
      reviews: { pending: 3, overdue: 1 },
      streak: 1,
    });

    const [saved] = await sessions.listByPlan(id);
    await sessions.update(saved, { ...changes, minutes: 60 }, today);
    expect((await metrics()).week.minutes).toBe(60);
    await sessions.remove((await sessions.listByPlan(id))[0]);
    expect((await metrics()).week.minutes).toBe(0);
  });
});
