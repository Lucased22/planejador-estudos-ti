// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createSupabaseSessionRepository } from '@/infrastructure/supabase/session-repository';
import {
  SUPABASE_ANON_KEY, blockArgs, call, day, exportedPlan, newUser, reviewArgs, rows,
  seedUser, sessionArgs, snapshot, sql, type Row, type Seeded, type TestUser,
} from './security-fixture';

describe.skipIf(!SUPABASE_ANON_KEY)('Regras e cotas no banco (RN09, RN19, RN22, RN24, RN25, RN29)', { timeout: 30_000 }, () => {
  const users: string[] = [];
  let u: Seeded;
  const track = <T extends TestUser>(user: T) => (users.push(user.id), user);
  const code = async (fn: string, args: Row, user: TestUser = u) =>
    (await user.client.rpc(fn, args)).error?.code ?? 'ok';
  const record = (changes: Row = {}) => ({
    p_id: randomUUID(), p_plan_id: u.plan, p_subject_id: u.subject, ...sessionArgs(), ...changes,
  });
  const complete = (changes: Row = {}) => ({
    p_completion_id: randomUUID(), p_topic_id: u.topic, p_version: 1, p_completed_on: day(),
    p_reviews: reviewArgs(), ...changes,
  });
  const round = (p_blocks: unknown) => ({
    p_plan_id: u.plan, p_round_number: 2, p_availability_version: 1, p_blocks,
  });
  const finishRound = () => sql(`update public.cycle_items set status = 'completed' where plan_id = '${u.plan}'`);
  const restore = (plans: unknown[], id = randomUUID()) => ({ p_restore_id: id, p_plans: plans });

  beforeEach(async () => {
    u = track(await seedUser({ timer: false }));
  });
  afterAll(() => {
    if (users.length) sql(`delete from auth.users where id in (${users.map((id) => `'${id}'`).join(',')})`);
  });

  it('recusa Sessão futura conforme o fuso do perfil', async () => {
    expect(await code('record_study_session', record({ p_studied_on: day(1) }))).toBe('PT422');
    expect(await code('update_study_session', { p_id: u.session, p_version: 1, ...sessionArgs(), p_studied_on: day(1) })).toBe('PT422');
    sql(`update public.user_profiles set timezone = 'Etc/GMT+12' where user_id = '${u.id}'`);
    const ahead = new Date(Date.now() + 26 * 3_600_000 - 12 * 3_600_000).toISOString().slice(0, 10);
    expect(await code('record_study_session', record({ p_studied_on: ahead }))).toBe('PT422');
    sql(`update public.user_profiles set timezone = 'Etc/GMT-14' where user_id = '${u.id}'`);
    expect(await code('record_study_session', record({ p_studied_on: ahead }))).toBe('ok');
  });

  it('entrega a mensagem do banco pela camada de repositório', async () => {
    await expect(
      createSupabaseSessionRepository(u.client).record(randomUUID(), u.plan, {
        subjectId: u.subject, topicId: null, type: 'theory', date: day(3), minutes: 10, answered: null, correct: null,
      }, null),
    ).rejects.toThrow(/não pode estar no futuro/);
  });

  it('recusa adiamento para o passado ou para antes do vencimento', async () => {
    const later = (await rows(u.client, 'reviews')).find((r) => r.interval_days === 7)!;
    const postpone = (due: string) => code('update_review', { p_id: later.id, p_version: 1, p_due_on: due });
    expect(await postpone(day(3))).toBe('PT422');
    expect(await postpone(day(-3))).toBe('PT422');
    expect(await postpone(day(10))).toBe('ok');
  });

  it('confere intervalos e vencimentos ao concluir Tópico', async () => {
    expect(await code('complete_topic', complete({ p_reviews: reviewArgs([1, 7, 30]) }))).toBe('PT409');
    expect(await code('complete_topic', complete({ p_reviews: reviewArgs([1, 7], 5) }))).toBe('PT422');
    expect(await code('complete_topic', complete({ p_completed_on: day(2), p_reviews: reviewArgs([1, 7], 2) }))).toBe('PT422');
    expect(await code('complete_topic', complete())).toBe('ok');
  });

  it('confere quantidade, duração e Disciplinas de uma Volta', async () => {
    finishRound();
    const { subject: a, otherSubject: b } = u;
    expect(await code('create_cycle_round', round(blockArgs(Array(700).fill(a))))).toBe('PT422');
    expect(await code('create_cycle_round', round(blockArgs([a, b, a], 60)))).toBe('PT422');
    expect(await code('create_cycle_round', round(blockArgs([a, b])))).toBe('PT409');
    expect(await code('create_cycle_round', round(blockArgs([a, a, a])))).toBe('PT409');
    sql(`update public.subjects set is_active = false where id = '${b}'`);
    expect(await code('create_cycle_round', round(blockArgs([a, b, a])))).toBe('PT409');
    expect(await code('create_cycle_round', round(blockArgs([a, a, a])))).toBe('ok');
  });

  it('mantém a duração da Volta no recálculo', async () => {
    const args = (minutes: number) => ({
      p_plan_id: u.plan, p_round_number: 1, p_subject_id: u.subject, p_name: 'Redes', p_weight: 1,
      p_difficulty: 2, p_is_active: true, p_subjects: u.subjects, p_items: u.blocks,
      p_blocks: blockArgs([u.subject, u.otherSubject, u.otherSubject], minutes),
    });
    expect(await code('recalculate_cycle', args(90))).toBe('PT422');
    expect(await code('recalculate_cycle', args(50))).toBe('ok');
  });

  it('aceita repetição idêntica e recusa o mesmo identificador com outro conteúdo', async () => {
    const cases: [string, Row, Row][] = [
      ['create_study_plan', { p_id: randomUUID(), p_name: 'Novo' }, { p_name: 'Outro' }],
      ['create_study_plan_from_model', { p_id: randomUUID(), p_name: 'M', p_subjects: [{ name: 'A', weight: 1, difficulty: 1, topics: ['T'] }] },
        { p_subjects: [{ name: 'B', weight: 1, difficulty: 1, topics: ['T'] }] }],
      ['record_study_session', record(), { p_duration_minutes: 99 }],
      ['complete_topic', complete(), { p_completed_on: day(-1) }],
      ['complete_review', { p_id: u.review, p_version: 1, p_session_id: randomUUID(), p_topic_id: null, p_studied_on: day(), p_duration_minutes: 10, p_questions_answered: null, p_questions_correct: null }, { p_duration_minutes: 11 }],
      ['start_study_timer', { p_id: randomUUID(), p_plan_id: u.plan, p_cycle_item_id: u.blocks[0].id }, { p_cycle_item_id: u.blocks[1].id }],
      ['restore_user_data', restore([exportedPlan()]), { p_plans: [exportedPlan('Outro')] }],
    ];
    for (const [fn, args, change] of cases) {
      expect([fn, await code(fn, args)]).toEqual([fn, 'ok']);
      expect([fn, await code(fn, args)]).toEqual([fn, 'ok']);
      expect([fn, await code(fn, { ...args, ...change })]).toEqual([fn, 'PT422']);
    }
  });

  it('aplica a cota por conta', async () => {
    sql(`insert into public.study_plans (id, user_id, name) select gen_random_uuid(), '${u.id}', 'P' from generate_series(1, 48)`);
    expect(await code('create_study_plan', { p_id: randomUUID(), p_name: 'Excesso' })).toBe('PT413');
    expect(await code('restore_user_data', restore([exportedPlan()]))).toBe('PT413');
    sql(`insert into public.subjects (id, user_id, plan_id, name, weight, difficulty)
      select gen_random_uuid(), '${u.id}', '${u.plan}', 'S' || n, 1, 1 from generate_series(1, 998) n`);
    const model = { p_id: randomUUID(), p_name: 'M', p_subjects: [{ name: 'A', weight: 1, difficulty: 1, topics: ['T'] }] };
    await call(u.client, 'delete_study_plan', { p_id: u.archived, p_name: 'Arquivado' });
    expect(await code('create_study_plan_from_model', model)).toBe('PT413');
  });

  it('limita a frequência de exportação e restauração', async () => {
    await call(u.client, 'export_user_data');
    sql(`update private.rate_limits set hits = 1000 where user_id = '${u.id}'`);
    expect(await code('export_user_data', {})).toBe('PT429');
    expect(await code('restore_user_data', restore([exportedPlan()]))).toBe('PT429');
    sql(`update private.rate_limits set window_start = now() - interval '2 hours' where user_id = '${u.id}'`);
    expect(await code('export_user_data', {})).toBe('ok');
  });

  it('valida vínculos antes de restaurar e aceita datas históricas', async () => {
    const before = snapshot(u.id);
    const broken = exportedPlan();
    broken.reviews[0].session_id = randomUUID();
    expect(await code('restore_user_data', restore([exportedPlan(), broken]))).toBe('22023');
    const crossed = exportedPlan();
    crossed.study_sessions[0].topic_id = crossed.subjects[1].topics[0].id;
    expect(await code('restore_user_data', restore([crossed]))).toBe('22023');
    expect(snapshot(u.id)).toBe(before);

    const other = track(await newUser());
    const old = exportedPlan();
    old.study_sessions[0].studied_on = '2001-05-05';
    old.topic_completions[0].completed_on = '2001-05-06';
    old.reviews.forEach((r) => (r.due_on = '2001-06-01'));
    expect(await code('restore_user_data', restore([old]), other)).toBe('ok');
  });
});
