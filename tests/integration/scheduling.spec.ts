// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { moveBlock, skipBlock } from '@/modules/scheduling/services/block-rules';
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

// Concluir Blocos chega com as Sessões; aqui o estado é preparado direto no banco local.
function completeBlocks(where: string) {
  execFileSync('docker', [
    'exec',
    'supabase_db_planejador-estudos-ti',
    'psql',
    '-U',
    'postgres',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    `update public.cycle_items set status = 'completed' where ${where}`,
  ]);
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

describe.skipIf(!SUPABASE_ANON_KEY)('Disponibilidade e Volta (RF04, RF05, RF06, RN03, RN04, RN07, RNF07)', () => {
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

  async function withCycle() {
    const ctx = await newPlan();
    await ctx.schedule.generateCycle(ctx.planId, input, null);
    const order = async () => (await ctx.schedule.load(ctx.planId)).round!.blocks;
    return { ...ctx, order, blocks: await order() };
  }
  const ids = (blocks: { id: string }[]) => blocks.map((b) => b.id);

  it('pula e reordena Blocos pendentes sem repetir o efeito ao tentar de novo', async () => {
    const { schedule, planId, order, blocks } = await withCycle();
    const skipped = skipBlock(blocks, blocks[0].id);
    await schedule.reorderBlocks(planId, 1, skipped);
    await schedule.reorderBlocks(planId, 1, skipped);
    expect(ids(await order())).toEqual(ids([...blocks.slice(1), blocks[0]]));

    const moved = moveBlock(await order(), blocks[0].id, -1);
    await schedule.reorderBlocks(planId, 1, moved);
    const after = await order();
    expect(ids(after)).toEqual(ids(moved));
    expect(after.reduce((sum, b) => sum + b.minutes, 0)).toBe(300);

    await expect(schedule.reorderBlocks(planId, 1, blocks)).rejects.toBeInstanceOf(
      ScheduleConflictError,
    );
    await expect(schedule.reorderBlocks(planId, 1, after.slice(1))).rejects.toBeInstanceOf(
      ScheduleConflictError,
    );
    expect(await order()).toEqual(after);
  });

  it('não altera Blocos concluídos ao reordenar', async () => {
    const { schedule, planId, order, blocks } = await withCycle();
    completeBlocks(`id = '${blocks[0].id}'`);
    const [done, ...pending] = await order();

    await expect(schedule.reorderBlocks(planId, 1, [...blocks].reverse())).rejects.toBeInstanceOf(
      ScheduleConflictError,
    );
    await schedule.reorderBlocks(planId, 1, [...pending].reverse());
    const after = await order();
    expect(after[0]).toEqual(done);
    expect(ids(after.slice(1))).toEqual(ids([...pending].reverse()));
  });

  it('gera a próxima Volta uma única vez ao concluir a atual', async () => {
    const { schedule, planId, blocks } = await withCycle();
    expect((await schedule.loadCurrent(planId)).round!.number).toBe(1);

    await schedule.saveAvailability(planId, { ...input, blockMinutes: 100 }, 1);
    completeBlocks(`plan_id = '${planId}'`);
    const done = (await schedule.load(planId)).round!;
    expect(done.blocks.every((b) => b.status === 'completed')).toBe(true);

    await Promise.all([schedule.loadCurrent(planId), schedule.loadCurrent(planId)]);
    const { round } = await schedule.loadCurrent(planId);
    expect(round!.number).toBe(2);
    expect(round!.blocks).toHaveLength(3);
    expect(round!.blocks.every((b) => b.minutes === 100 && b.status === 'pending')).toBe(true);
    expect(ids(round!.blocks)).not.toContain(blocks[0].id);
  });

  it('mantém a Volta concluída quando não é possível gerar a próxima', async () => {
    const { schedule, planId } = await withCycle();
    await schedule.saveAvailability(planId, { ...input, minutes: [0, 0, 0, 0, 0, 0, 0] }, 1);
    completeBlocks(`plan_id = '${planId}'`);
    expect((await schedule.loadCurrent(planId)).round!.number).toBe(1);
  });

  it('um usuário não reordena os Blocos de outro', async () => {
    const owner = await withCycle();
    const other = await newUser();
    await expect(
      other.schedule.reorderBlocks(owner.planId, 1, [...owner.blocks].reverse()),
    ).rejects.toThrow();
    expect(await owner.order()).toEqual(owner.blocks);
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
