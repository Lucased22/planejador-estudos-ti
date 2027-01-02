// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseSchedulingRepository } from '@/infrastructure/supabase/scheduling-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { createPlanService } from '@/modules/plans/services/plan-service';
import {
  createSchedulingService,
  ScheduleConflictError,
  ScheduleValidationError,
} from '@/modules/scheduling/services/scheduling-service';
import { createSubjectService } from '@/modules/subjects/services/subject-service';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

const input = { minutes: [100, 0, 100, 0, 100, 0, 0], blockMinutes: 50, reviewMinutes: 30 };

async function newUser() {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signUp({
    email: `ciclo-${randomUUID()}@exemplo.com`,
    password: 'senha-segura-123',
  });
  if (error) throw error;
  const plans = createPlanService(createSupabasePlanRepository(client));
  const subjects = createSubjectService(createSupabaseSubjectRepository(client));
  const repository = createSupabaseSchedulingRepository(client);
  return { client, plans, subjects, repository, schedule: createSchedulingService(repository, subjects) };
}

async function newPlan() {
  const user = await newUser();
  const plan = await user.plans.createFromModel(randomUUID(), {
    schema_version: 1,
    name: 'Plano',
    exam_date: null,
    subjects: [
      { name: 'Redes', weight: 4, difficulty: 2, topics: ['OSI'] },
      { name: 'SQL', weight: 2, difficulty: 2, topics: ['Join'] },
      { name: 'Inglês', weight: 5, difficulty: 3, topics: ['Leitura'] },
    ],
  });
  const [first, second, third] = await user.subjects.listByPlan(plan.id);
  await user.subjects.setSubjectActive(third, false);
  return { ...user, planId: plan.id, first, second };
}

describe.skipIf(!SUPABASE_ANON_KEY)('Disponibilidade e Volta (RF04, RF05, RN03, RNF07)', () => {
  it('salva e edita a Disponibilidade, recusando versão desatualizada', async () => {
    const { schedule, planId } = await newPlan();
    expect(await schedule.load(planId)).toEqual({ availability: null, round: null });

    await schedule.saveAvailability(planId, input, null);
    await schedule.saveAvailability(planId, input, null);
    const saved = (await schedule.load(planId)).availability!;
    expect(saved).toEqual({ ...input, version: 1 });
    await expect(
      schedule.saveAvailability(planId, { ...input, blockMinutes: 60 }, null),
    ).rejects.toBeInstanceOf(ScheduleConflictError);

    const edited = { ...input, blockMinutes: 60 };
    await schedule.saveAvailability(planId, edited, saved.version);
    await schedule.saveAvailability(planId, edited, saved.version);
    await expect(
      schedule.saveAvailability(planId, { ...input, reviewMinutes: 20 }, saved.version),
    ).rejects.toBeInstanceOf(ScheduleConflictError);
    expect((await schedule.load(planId)).availability).toMatchObject(edited);
  });

  it('recusa durações fora dos limites e Ciclo sem tempo disponível', async () => {
    const { schedule, planId } = await newPlan();
    await expect(
      schedule.saveAvailability(planId, { ...input, blockMinutes: 10 }, null),
    ).rejects.toBeInstanceOf(ScheduleValidationError);
    await expect(
      schedule.generateCycle(planId, { ...input, minutes: [0, 0, 0, 0, 0, 0, 0] }, null),
    ).rejects.toBeInstanceOf(ScheduleValidationError);
    expect(await schedule.load(planId)).toEqual({ availability: null, round: null });
  });

  it('gera a Volta só com Disciplinas ativas e sem duplicar ao repetir', async () => {
    const { schedule, planId, first, second } = await newPlan();
    await Promise.all([
      schedule.generateCycle(planId, input, null),
      schedule.generateCycle(planId, input, null),
    ]);
    await schedule.generateCycle(planId, input, null);

    const { round } = await schedule.load(planId);
    expect(round!.number).toBe(1);
    const ids = round!.blocks.map((block) => block.subjectId);
    expect(ids).toHaveLength(6);
    expect(ids.filter((id) => id === first.id)).toHaveLength(4);
    expect(ids.filter((id) => id === second.id)).toHaveLength(2);
    expect(ids[0]).toBe(first.id);
    expect(round!.blocks.every((b) => b.minutes === 50 && b.status === 'pending')).toBe(true);
  });

  it('mudar a Disponibilidade preserva os Blocos da Volta atual', async () => {
    const { schedule, planId } = await newPlan();
    await schedule.generateCycle(planId, input, null);
    const before = await schedule.load(planId);
    await schedule.saveAvailability(planId, { ...input, blockMinutes: 30 }, 1);
    expect((await schedule.load(planId)).round).toEqual(before.round);
  });

  it('recusa gravar Volta calculada com Disponibilidade desatualizada', async () => {
    const { schedule, repository, planId, first } = await newPlan();
    await schedule.saveAvailability(planId, input, null);
    await schedule.saveAvailability(planId, { ...input, blockMinutes: 30 }, 1);
    await expect(
      repository.createRound(planId, 1, 1, [{ subjectId: first.id, minutes: 50 }]),
    ).rejects.toBeInstanceOf(ScheduleConflictError);
    expect((await schedule.load(planId)).round).toBeNull();
  });

  it('um usuário não vê nem altera a Disponibilidade e o Ciclo de outro', async () => {
    const owner = await newPlan();
    const other = await newPlan();
    await owner.schedule.generateCycle(owner.planId, input, null);
    const before = await owner.schedule.load(owner.planId);

    expect(await other.schedule.load(owner.planId)).toEqual({ availability: null, round: null });
    await expect(other.schedule.saveAvailability(owner.planId, input, null)).rejects.toThrow();
    await expect(other.schedule.saveAvailability(owner.planId, input, 1)).rejects.toThrow();
    await expect(
      other.repository.createRound(owner.planId, 2, 1, [{ subjectId: owner.first.id, minutes: 50 }]),
    ).rejects.toThrow();

    await other.schedule.saveAvailability(other.planId, input, null);
    await expect(
      other.repository.createRound(other.planId, 1, 1, [{ subjectId: owner.first.id, minutes: 50 }]),
    ).rejects.toThrow();
    expect(await owner.schedule.load(owner.planId)).toEqual(before);
  });
});
