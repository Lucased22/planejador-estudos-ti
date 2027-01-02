// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { builtInPlanModels } from '@/modules/plans/models/built-in-plan-models';
import { parsePlanModel } from '@/modules/plans/services/plan-model-rules';
import { createPlanService } from '@/modules/plans/services/plan-service';
import type { PlanModel } from '@/modules/plans/types';
import { createSubjectService } from '@/modules/subjects/services/subject-service';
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
  const { error } = await client.auth.signUp({
    email: `modelo-${randomUUID()}@exemplo.com`,
    password: 'senha-segura-123',
  });
  if (error) throw error;
  const repository = createSupabasePlanRepository(client);
  const subjects = createSubjectService(createSupabaseSubjectRepository(client));
  const content = async (planId: string) =>
    (await subjects.listByPlan(planId)).map(({ name, weight, difficulty, topics }) => ({
      name,
      weight,
      difficulty,
      topics: topics.map((topic) => topic.name),
    }));
  return { repository, subjects, content, plans: createPlanService(repository) };
}

const model: PlanModel = {
  schema_version: 1,
  name: 'Concurso X',
  exam_date: '2027-06-01',
  subjects: [
    { name: 'Redes', weight: 5, difficulty: 3, topics: ['TCP', 'DNS', 'OSI'] },
    { name: 'Banco de Dados', weight: 1, difficulty: 1, topics: ['SQL'] },
  ],
};

describe.skipIf(!SUPABASE_ANON_KEY)('criação por Modelo de plano (RF14, RF15, RN14)', () => {
  it('cria o Plano com Disciplinas e Tópicos na ordem do JSON importado', async () => {
    const { plans, subjects, content } = await newUser();
    const parsed = parsePlanModel(`\`\`\`json\n${JSON.stringify(model)}\n\`\`\``, '2027-01-01');
    if (!parsed.valid) throw new Error(parsed.errors.join(' '));

    const plan = await plans.createFromModel(randomUUID(), parsed.model);

    expect(plan).toMatchObject({ name: 'Concurso X', examDate: '2027-06-01', isActive: true });
    expect(await content(plan.id)).toEqual(model.subjects);
    const [first] = await subjects.listByPlan(plan.id);
    expect(first.isActive).toBe(true);
    expect(first.topics.every((topic) => topic.status === 'pending')).toBe(true);
  });

  it('cria o Plano do modelo da ANPD com 16 Disciplinas', async () => {
    const { plans, content } = await newUser();
    const anpd = builtInPlanModels.find(({ id }) => id === 'anpd-2026-cargo-4')!.model;

    const plan = await plans.createFromModel(randomUUID(), anpd);

    const created = await content(plan.id);
    expect(plan.examDate).toBe('2027-04-18');
    expect(created).toHaveLength(16);
    expect(created).toEqual(anpd.subjects);
  });

  it('repetir a criação não duplica Plano, Disciplinas nem Tópicos', async () => {
    const { plans, content } = await newUser();
    const id = randomUUID();
    await Promise.all([plans.createFromModel(id, model), plans.createFromModel(id, model)]);
    await plans.createFromModel(id, model);

    expect(await plans.list()).toHaveLength(1);
    expect(await content(id)).toEqual(model.subjects);
  });

  it('não grava nada quando parte do modelo falha no banco', async () => {
    const { plans, repository } = await newUser();
    const broken = {
      ...model,
      subjects: [...model.subjects, { ...model.subjects[0], name: 'Outra', weight: 9 }],
    };
    await expect(plans.createFromModel(randomUUID(), broken)).rejects.toThrow('O peso');
    // Direto no repositório, para exercitar a transação sem a validação do serviço.
    await expect(repository.createFromModel(randomUUID(), broken)).rejects.toThrow();

    expect(await plans.list()).toEqual([]);
  });

  it('um usuário não usa o id do Plano de outro', async () => {
    const owner = await newUser();
    const other = await newUser();
    const plan = await owner.plans.createFromModel(randomUUID(), model);

    await expect(other.plans.createFromModel(plan.id, model)).rejects.toThrow();
    expect(await other.content(plan.id)).toEqual([]);
    expect(await owner.content(plan.id)).toEqual(model.subjects);
  });
});
