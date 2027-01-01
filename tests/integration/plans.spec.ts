// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabasePlanRepository } from '@/infrastructure/supabase/plan-repository';
import {
  createPlanService,
  PlanConflictError,
  PlanUnavailableError,
} from '@/modules/plans/services/plan-service';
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
    email: `planos-${randomUUID()}@exemplo.com`,
    password: 'senha-segura-123',
  });
  if (error) throw error;
  return { client, plans: createPlanService(createSupabasePlanRepository(client)) };
}

const input = (name: string, examDate: string | null = null) => ({ name, examDate });

describe.skipIf(!SUPABASE_ANON_KEY)('Planos contra Supabase local (RF02, RN17, RNF07)', () => {
  it('o primeiro Plano vira ativo e os seguintes preservam o Plano ativo', async () => {
    const { plans } = await newUser();
    const first = await plans.create(randomUUID(), input(' ANPD ', '2027-04-18'));
    const second = await plans.create(randomUUID(), input('BCB'));

    expect(first).toMatchObject({ name: 'ANPD', examDate: '2027-04-18', isActive: true });
    expect(second).toMatchObject({ name: 'BCB', examDate: null, isActive: false });
    expect((await plans.list()).map((plan) => plan.name)).toEqual(['ANPD', 'BCB']);
  });

  it('repetir a criação não duplica o Plano', async () => {
    const { plans } = await newUser();
    const id = randomUUID();
    await Promise.all([plans.create(id, input('ANPD')), plans.create(id, input('ANPD'))]);
    await plans.create(id, input('ANPD'));

    expect(await plans.list()).toHaveLength(1);
  });

  it('repetir a criação com outros valores corrige o Plano, sem sobrescrever edição posterior', async () => {
    const { plans } = await newUser();
    const id = randomUUID();
    await plans.create(id, input('ANPD'));
    const fixed = await plans.create(id, input('ANPD TI'));
    expect(fixed.name).toBe('ANPD TI');

    await plans.update(fixed, input('Remoto'));
    await expect(plans.create(id, input('Outro'))).rejects.toBeInstanceOf(PlanConflictError);
    expect((await plans.list())[0].name).toBe('Remoto');
  });

  it('criações simultâneas resultam em um único Plano ativo', async () => {
    const { plans } = await newUser();
    await Promise.all(['A', 'B', 'C', 'D'].map((name) => plans.create(randomUUID(), input(name))));

    const list = await plans.list();
    expect(list).toHaveLength(4);
    expect(list.filter((plan) => plan.isActive)).toHaveLength(1);
  });

  it('troca o Plano ativo mantendo apenas um', async () => {
    const { plans } = await newUser();
    await plans.create(randomUUID(), input('A'));
    const b = await plans.create(randomUUID(), input('B'));
    const c = await plans.create(randomUUID(), input('C'));

    await Promise.all([plans.activate(b.id), plans.activate(c.id)]);
    await plans.activate(c.id);
    await plans.activate(c.id);

    const active = (await plans.list()).filter((plan) => plan.isActive);
    expect(active.map((plan) => plan.id)).toEqual([c.id]);
  });

  it('edita nome e data e recusa versão desatualizada', async () => {
    const { plans } = await newUser();
    const plan = await plans.create(randomUUID(), input('ANPD', '2027-04-18'));

    const edited = await plans.update(plan, input('ANPD TI'));
    expect(edited).toMatchObject({ name: 'ANPD TI', examDate: null, isActive: true });

    expect(await plans.update(plan, input('ANPD TI'))).toEqual(edited);
    await expect(plans.update(plan, input('Outro'))).rejects.toBeInstanceOf(PlanConflictError);
    expect((await plans.list())[0].name).toBe('ANPD TI');
  });

  it('trocar o Plano ativo não invalida uma edição em andamento', async () => {
    const { plans } = await newUser();
    const a = await plans.create(randomUUID(), input('A'));
    const b = await plans.create(randomUUID(), input('B'));
    await plans.activate(b.id);

    expect(await plans.update(a, input('A2'))).toMatchObject({ name: 'A2', isActive: false });
  });

  it('Plano arquivado sai da lista e não pode ser ativado', async () => {
    const { client, plans } = await newUser();
    const a = await plans.create(randomUUID(), input('A'));
    const b = await plans.create(randomUUID(), input('B'));

    // A ação de arquivar chega na #16; aqui o estado é preparado direto na tabela.
    const { error } = await client
      .from('study_plans')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', a.id);
    expect(error).toBeNull();

    expect((await plans.list()).map((plan) => [plan.id, plan.isActive])).toEqual([[b.id, false]]);
    await expect(plans.activate(a.id)).rejects.toBeInstanceOf(PlanUnavailableError);
    await expect(plans.update(a, input('X'))).rejects.toBeInstanceOf(PlanUnavailableError);
    expect((await plans.create(randomUUID(), input('C'))).isActive).toBe(true);
  });

  it('um usuário não vê nem altera o Plano de outro', async () => {
    const owner = await newUser();
    const other = await newUser();
    const plan = await owner.plans.create(randomUUID(), input('Privado'));

    expect(await other.plans.list()).toEqual([]);
    await expect(other.plans.update(plan, input('Invadido'))).rejects.toBeInstanceOf(
      PlanUnavailableError,
    );
    await expect(other.plans.activate(plan.id)).rejects.toBeInstanceOf(PlanUnavailableError);
    await expect(other.plans.create(plan.id, input('Invadido'))).rejects.toThrow();

    expect(await owner.plans.list()).toEqual([plan]);
  });
});
