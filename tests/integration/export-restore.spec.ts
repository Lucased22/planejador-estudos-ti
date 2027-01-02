// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseReviewRepository } from '@/infrastructure/supabase/review-repository';
import { createSupabaseSchedulingRepository } from '@/infrastructure/supabase/scheduling-repository';
import { createSupabaseSessionRepository } from '@/infrastructure/supabase/session-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { createSupabaseExportRepository } from '@/infrastructure/supabase/export-repository';
import { InvalidExportError, createExportService } from '@/modules/plans/services/export-service';
import type { DataExport, ExportedPlan } from '@/modules/plans/types';
import { createPlanService } from '@/modules/plans/services/plan-service';
import { createReviewService } from '@/modules/reviews/services/review-service';
import { createSchedulingService } from '@/modules/scheduling/services/scheduling-service';
import { createSessionService } from '@/modules/study-sessions/services/session-service';
import { createSubjectService } from '@/modules/subjects/services/subject-service';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';
const TODAY = '2026-12-16';

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

async function newUser() {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signUp({
    email: `exportacao-${randomUUID()}@exemplo.com`,
    password: 'senha-segura-123',
  });
  if (error) throw error;
  
  const plans = createPlanService(createSupabasePlanRepository(client));
  const subjects = createSubjectService(createSupabaseSubjectRepository(client));
  const schedule = createSchedulingService(createSupabaseSchedulingRepository(client), subjects);
  const sessions = createSessionService(createSupabaseSessionRepository(client), schedule);
  const reviews = createReviewService(createSupabaseReviewRepository(client), schedule);
  const repository = createSupabaseExportRepository(client);
  const exports = createExportService(repository);
  const dump = async (): Promise<ExportedPlan[]> => (JSON.parse(await exports.exportData()) as DataExport).plans;
  return { client, repository, exports, dump, plans, subjects, schedule, sessions, reviews };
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

const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
const idsOf = (plans: ExportedPlan[]) => new Set(JSON.stringify(plans).match(UUID));
/** Troca os identificadores pela ordem em que aparecem. */
function shape(plans: ExportedPlan[]) {
  const seen = new Map<string, string>();
  return JSON.stringify(plans).replace(UUID, (id) => {
    if (!seen.has(id)) seen.set(id, `#${seen.size}`);
    return seen.get(id)!;
  });
}

describe.skipIf(!SUPABASE_ANON_KEY)('Exportação e restauração (RF12, RN07, RN09, RN28, RNF08)', () => {
  it('restaura todos os dados em uma conta separada, com novos identificadores', async () => {
    const owner = await newUser();
    const old = await fullPlan(owner, 'Antigo');
    await owner.plans.archive(old);
    await fullPlan(owner, 'Atual');
    const text = await owner.exports.exportData();
    const original = await owner.dump();
    expect(original[0].archived_at).not.toBeNull();
    expect(original[0].study_sessions).toHaveLength(2);
    expect(original[0].reviews.map((r) => r.status).sort()).toEqual(['completed', 'pending']);

    const other = await newUser();
    expect(await other.dump()).toEqual([]);
    const restoreId = randomUUID();
    const data = other.exports.parse(text);
    await Promise.all([other.exports.restore(restoreId, data), other.exports.restore(restoreId, data)]);

    const restored = await other.dump();
    expect(shape(restored)).toBe(shape(original));
    const before = idsOf(original);
    expect([...idsOf(restored)].some((id) => before.has(id))).toBe(false);
    expect((await other.plans.list()).map((p) => [p.name, p.isActive])).toEqual([['Atual', true]]);
  });

  it('nunca altera dados existentes na mesma conta', async () => {
    const user = await newUser();
    const plan = await fullPlan(user);
    const data = user.exports.parse(await user.exports.exportData());
    await user.plans.update(plan, { name: 'Editado', examDate: null });
    const before = await user.dump();

    await user.exports.restore(randomUUID(), data);
    const after = await user.dump();
    expect(after).toHaveLength(2);
    expect(after.find((p) => p.id === plan.id)).toEqual(before[0]);
    expect(after.find((p) => p.id !== plan.id)).toMatchObject({ name: 'ANPD TI', is_active: false });
  });

  it('recusa um arquivo inválido sem gravar nada', async () => {
    const user = await newUser();
    await fullPlan(user);
    const data = user.exports.parse(await user.exports.exportData());
    const other = await newUser();
    const broken = structuredClone(data);
    const second = { ...structuredClone(broken.plans[0]), id: randomUUID() };
    second.reviews[0].session_id = data.plans[0].study_sessions[0].id;
    second.study_sessions = [];
    broken.plans.push(second);

    expect(() => other.exports.parse(JSON.stringify(broken))).toThrow(InvalidExportError);
    await expect(other.repository.restore(randomUUID(), broken.plans)).rejects.toBeInstanceOf(
      InvalidExportError,
    );
    expect(await other.dump()).toEqual([]);
  });
});
