// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSupabaseSubjectRepository } from '@/infrastructure/supabase/subject-repository';
import { SUPABASE_ANON_KEY, call, rows, seedUser, sql, type Row, type Seeded } from './security-fixture';

describe.skipIf(!SUPABASE_ANON_KEY)('Escritas com versão obrigatória (RN09, RN25)', { timeout: 30_000 }, () => {
  let u: Seeded;
  const code = async (fn: string, args: Row) => (await u.client.rpc(fn, args)).error?.code ?? 'ok';

  beforeAll(async () => {
    u = await seedUser({ timer: false });
  });
  afterAll(() => {
    if (u) sql(`delete from auth.users where id = '${u.id}'`);
  });

  it('exige a versão atual e aceita a repetição da mesma gravação', async () => {
    const cases: [string, Row, Row][] = [
      ['update_study_plan', { p_id: u.plan, p_version: 1, p_name: 'Editado', p_exam_date: null }, { p_name: 'Outro' }],
      ['update_subject', { p_id: u.subject, p_version: 1, p_name: 'Editada' }, { p_name: 'Outra' }],
      ['update_topic', { p_id: u.topic, p_version: 1, p_name: 'Editado' }, { p_name: 'Outro' }],
      ['save_weekly_availability', { p_plan_id: u.plan, p_version: 1, p_minutes: [150, 0, 0, 0, 0, 0, 0], p_block_minutes: 50, p_review_minutes: 20 }, { p_review_minutes: 25 }],
      ['save_user_profile', { p_user_id: u.id, p_version: 1, p_timezone: 'America/Manaus' }, { p_timezone: 'UTC' }],
    ];
    for (const [fn, args, change] of cases) {
      if (fn !== 'save_user_profile') expect([fn, await code(fn, { ...args, p_version: null })]).toEqual([fn, 'PT409']);
      expect([fn, await code(fn, args)]).toEqual([fn, 'ok']);
      expect([fn, await code(fn, args)]).toEqual([fn, 'ok']);
      expect([fn, await code(fn, { ...args, ...change })]).toEqual([fn, 'PT409']);
    }
  });

  it('só dispensa o recálculo nos casos da RN25', async () => {
    const edit = (version: number, change: Row) => code('update_subject', { p_id: u.otherSubject, p_version: version, ...change });
    expect(await edit(1, { p_weight: 5 })).toBe('PT409');
    expect(await edit(1, { p_is_active: false })).toBe('PT409');
    expect(await edit(1, { p_weight: 4, p_difficulty: 1 })).toBe('ok');
    sql(`update public.cycle_items set status = 'completed' where plan_id = '${u.plan}'`);
    expect(await edit(2, { p_is_active: false })).toBe('ok');
    expect(await edit(3, { p_weight: 1 })).toBe('ok');
  });

  it('cria sem duplicar e recusa Plano arquivado', async () => {
    const args = { p_id: randomUUID(), p_plan_id: u.plan, p_name: 'Nova', p_weight: 1, p_difficulty: 1 };
    await Promise.all([call(u.client, 'create_subject', args), call(u.client, 'create_subject', args)]);
    expect((await rows(u.client, 'subjects')).filter((s) => s.id === args.p_id)).toHaveLength(1);
    expect(await code('create_subject', { ...args, p_id: randomUUID(), p_plan_id: u.archived })).toBe('P0002');
    expect(await code('update_study_plan', { p_id: u.archived, p_version: 2, p_name: 'X', p_exam_date: null })).toBe('P0002');
  });

  it('carrega todas as Disciplinas além de uma página', async () => {
    sql(`insert into public.subjects (id, user_id, plan_id, name, weight, difficulty)
      select gen_random_uuid(), '${u.id}', '${u.plan}', 'S' || n, 1, 1 from generate_series(1, 600) n`);
    const list = await createSupabaseSubjectRepository(u.client).listByPlan(u.plan);
    expect(new Set(list.map((s) => s.id)).size).toBe(603);
  });
});
