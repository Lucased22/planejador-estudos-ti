// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SUPABASE_ANON_KEY, TABLES, blockArgs, call, day, exportedPlan, newClient, reviewArgs, rows,
  seedUser, sessionArgs, snapshot, sql, type Row, type Seeded,
} from './security-fixture';

const model = [{ name: 'Redes', weight: 3, difficulty: 2, topics: ['OSI'] }];

const recalc = (u: Seeded) => ({
  p_plan_id: u.plan, p_round_number: 1, p_subject_id: u.subject, p_name: 'Invadida',
  p_weight: 1, p_difficulty: 1, p_is_active: true, p_subjects: u.subjects, p_items: u.blocks,
  p_blocks: blockArgs([u.subject, u.otherSubject]),
});
const record = (u: Seeded) => ({
  p_id: randomUUID(), p_plan_id: u.plan, p_subject_id: u.subject, ...sessionArgs(),
});
const finish = (u: Seeded) => ({
  p_id: u.timer, p_version: 2, ...sessionArgs(), p_cycle_item_id: u.blocks[0].id, p_cycle_item_version: 1,
});
const completeReview = (u: Seeded) => ({
  p_id: u.review, p_version: 1, p_session_id: randomUUID(), p_topic_id: u.doneTopic,
  p_studied_on: day(), p_duration_minutes: 20, p_questions_answered: null, p_questions_correct: null,
});
const completeTopic = (u: Seeded) => ({
  p_completion_id: randomUUID(), p_topic_id: u.topic, p_version: 1, p_completed_on: day(),
  p_reviews: reviewArgs(),
});
const newRound = (u: Seeded) => ({
  p_plan_id: u.plan, p_round_number: 2, p_availability_version: 1,
  p_blocks: blockArgs([u.subject, u.otherSubject, u.subject]),
});

type Attack = [fn: string, args: (a: Seeded, b: Seeded) => Row];

const denied: Attack[] = [
  ['save_user_profile', (a) => ({ p_user_id: a.id, p_timezone: 'America/Manaus', p_version: 1 })],
  ['save_user_profile', (a) => ({ p_user_id: a.id, p_timezone: 'America/Manaus' })],
  ['update_study_plan', (a) => ({ p_id: a.plan, p_version: 1, p_name: 'Invadido', p_exam_date: null })],
  ['create_subject', (a) => ({ p_id: randomUUID(), p_plan_id: a.plan, p_name: 'X', p_weight: 1, p_difficulty: 1 })],
  ['create_subject', (a, b) => ({ p_id: a.subject, p_plan_id: b.plan, p_name: 'X', p_weight: 1, p_difficulty: 1 })],
  ['update_subject', (a) => ({ p_id: a.subject, p_version: 1, p_name: 'X' })],
  ['create_topic', (a) => ({ p_id: randomUUID(), p_subject_id: a.subject, p_name: 'X' })],
  ['create_topic', (a, b) => ({ p_id: a.topic, p_subject_id: b.subject, p_name: 'X' })],
  ['update_topic', (a) => ({ p_id: a.topic, p_version: 1, p_name: 'X' })],
  ['save_weekly_availability', (a) => ({ p_plan_id: a.plan, p_minutes: [60, 0, 0, 0, 0, 0, 0], p_block_minutes: 60, p_review_minutes: 30, p_version: 1 })],
  ['create_study_plan', (a) => ({ p_id: a.plan, p_name: 'Plano' })],
  ['create_study_plan_from_model', (a) => ({ p_id: a.plan, p_name: 'Plano', p_subjects: model })],
  ['activate_study_plan', (a) => ({ p_id: a.plan })],
  ['archive_study_plan', (a) => ({ p_id: a.plan, p_version: 1 })],
  ['create_cycle_round', newRound],
  ['create_cycle_round', (a) => ({ ...newRound(a), p_round_number: 1 })],
  ['reorder_cycle_items', (a) => ({ p_plan_id: a.plan, p_round_number: 1, p_items: [...a.blocks].reverse() })],
  ['reorder_cycle_items', (a, b) => ({ p_plan_id: b.plan, p_round_number: 1, p_items: [...a.blocks].reverse() })],
  ['recalculate_cycle', recalc],
  ['recalculate_cycle', (a, b) => ({ ...recalc(b), p_subject_id: a.subject })],
  ['recalculate_cycle', (a, b) => ({ ...recalc(b), p_blocks: blockArgs([a.subject, a.subject, a.subject]) })],
  ['record_study_session', record],
  ['record_study_session', (a, b) => ({ ...record(b), p_id: a.session })],
  ['record_study_session', (a, b) => ({ ...record(b), p_subject_id: a.subject })],
  ['record_study_session', (a, b) => ({ ...record(b), p_topic_id: a.topic })],
  ['record_study_session', (a, b) => ({ ...record(b), p_cycle_item_id: a.blocks[0].id, p_cycle_item_version: 1 })],
  ['update_study_session', (a) => ({ p_id: a.session, p_version: 1, ...sessionArgs() })],
  ['update_study_session', (a, b) => ({ p_id: b.session, p_version: 1, ...sessionArgs(), p_topic_id: a.topic })],
  ['start_study_timer', (a) => ({ p_id: randomUUID(), p_plan_id: a.plan, p_cycle_item_id: a.blocks[0].id })],
  ['start_study_timer', (a, b) => ({ p_id: a.timer, p_plan_id: b.plan, p_cycle_item_id: b.blocks[0].id })],
  ['start_study_timer', (a, b) => ({ p_id: randomUUID(), p_plan_id: b.plan, p_cycle_item_id: a.blocks[0].id })],
  ['set_study_timer_paused', (a) => ({ p_id: a.timer, p_version: 2, p_paused: false })],
  ['finish_study_timer', finish],
  ['complete_topic', completeTopic],
  ['complete_topic', (a, b) => ({ ...completeTopic(b), p_completion_id: a.completion })],
  ['complete_topic', (a, b) => ({ ...completeTopic(b), p_reviews: reviewArgs().map((r, i) => (i ? r : { ...r, id: a.review })) })],
  ['set_topic_status', (a) => ({ p_topic_id: a.doneTopic, p_version: 1, p_status: 'pending' })],
  ['update_review', (a) => ({ p_id: a.review, p_version: 1, p_due_on: day(20) })],
  ['update_review', (a) => ({ p_id: a.review, p_version: 1, p_due_on: null })],
  ['complete_review', completeReview],
  ['complete_review', (a, b) => ({ ...completeReview(b), p_session_id: a.session })],
  ['complete_review', (a, b) => ({ ...completeReview(b), p_topic_id: a.doneTopic })],
  ['save_review_settings', (a) => ({ p_plan_id: a.plan, p_intervals: [3], p_version: 1 })],
];

// Exclusões são idempotentes e ignoram identificadores que não pertencem a quem chama.
const ignored: Attack[] = [
  ['delete_study_plan', (a) => ({ p_id: a.archived, p_name: 'Arquivado' })],
  ['delete_study_session', (a) => ({ p_id: a.session, p_version: 1 })],
  ['discard_study_timer', (a) => ({ p_id: a.timer, p_version: 2 })],
];

const ownOnly: Attack[] = [
  ['delete_own_account', () => ({})],
  ['get_study_timer', () => ({})],
  ['export_user_data', () => ({})],
  ['restore_user_data', (a) => ({ p_restore_id: randomUUID(), p_plans: [{ ...exportedPlan('Cópia'), id: a.plan }] })],
];

const patches: Record<(typeof TABLES)[number], Row> = {
  user_profiles: { timezone: 'America/Manaus' },
  study_plans: { name: 'Invadido' },
  subjects: { name: 'Invadida', weight: 1 },
  topics: { name: 'Invadido' },
  weekly_availability: { block_minutes: 60 },
  cycle_items: { status: 'completed' },
  study_sessions: { duration_minutes: 1 },
  timer_state: { accumulated_seconds: 1 },
  review_settings: { intervals: [2] },
  topic_completions: { completed_on: '2020-01-01' },
  reviews: { status: 'dismissed' },
};

function inserts(a: Seeded): Partial<Record<(typeof TABLES)[number], Row[]>> {
  return {
    user_profiles: [{ user_id: a.id, timezone: 'UTC' }],
    subjects: [{ id: randomUUID(), plan_id: a.plan, name: 'Nova', weight: 1, difficulty: 1 }],
    topics: [{ id: randomUUID(), subject_id: a.subject, name: 'Novo' }],
    weekly_availability: [{ plan_id: a.archived, minutes: [60, 0, 0, 0, 0, 0, 0], block_minutes: 50, review_minutes: 30 }],
  };
}

describe.skipIf(!SUPABASE_ANON_KEY)('Isolamento entre contas (RNF07)', { timeout: 30_000 }, () => {
  const visitor = newClient();
  let a: Seeded;
  let b: Seeded;
  let before: string;
  const samples = new Map<string, Row>();

  beforeAll(async () => {
    a = await seedUser();
    b = await seedUser({ timer: false });
    for (const table of TABLES) samples.set(table, (await rows(a.client, table))[0]);
    before = snapshot(a.id);
  }, 30_000);

  afterAll(() => {
    for (const u of [a, b]) if (u) sql(`delete from auth.users where id = '${u.id}'`);
  });

  it('cobre todas as tabelas e funções expostas', () => {
    const tables = sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v','m','p') order by 1`);
    expect(tables.split('\n')).toEqual([...TABLES].sort());
    const functions = sql(`select proname from pg_proc where pronamespace = 'public'::regnamespace
      and prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
      and proname <> 'is_valid_timezone'
      and has_function_privilege('authenticated', oid, 'execute') order by 1`);
    const covered = [...new Set([...denied, ...ignored, ...ownOnly].map(([fn]) => fn))].sort();
    expect(functions.split('\n')).toEqual(covered);
  });

  it('mantém RLS em todas as tabelas e nenhum privilégio para visitantes', () => {
    expect(sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)).toBe('');
    expect(sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
      and (has_any_column_privilege('anon', oid, 'select,insert,update') or has_table_privilege('anon', oid, 'delete,truncate')
        or has_table_privilege('authenticated', oid, 'truncate'))`)).toBe('');
    expect(sql(`select proname from pg_proc where pronamespace = 'public'::regnamespace
      and prorettype not in ('trigger'::regtype, 'event_trigger'::regtype) and proname <> 'is_valid_timezone'
      and has_function_privilege('anon', oid, 'execute')`)).toBe('');
    expect(sql(`select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
      and not exists (select 1 from unnest(proconfig) c where c like 'search_path=%')`)).toBe('');
  });

  it('nenhuma tabela aceita escrita direta, nem do dono', async () => {
    expect(sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
      and (has_any_column_privilege('authenticated', oid, 'insert,update') or has_table_privilege('authenticated', oid, 'delete'))`)).toBe('');
    for (const table of TABLES) {
      const { error } = await a.client.from(table).update(patches[table]).eq('user_id', a.id);
      expect([table, error?.code]).toEqual([table, '42501']);
    }
  });

  describe.each(TABLES)('tabela %s', (table) => {
    it('recusa o visitante', async () => {
      const sample = samples.get(table)!;
      expect((await visitor.from(table).select('*')).error?.code).toBe('42501');
      expect((await visitor.from(table).insert(sample)).error).not.toBeNull();
      expect((await visitor.from(table).update(patches[table]).eq('user_id', a.id)).error).not.toBeNull();
      expect((await visitor.from(table).delete().eq('user_id', a.id)).error).not.toBeNull();
    });

    it('mostra a cada usuário só as próprias linhas', async () => {
      const own = await rows(a.client, table);
      expect(own.length).toBeGreaterThan(0);
      expect(own.every((r) => r.user_id === a.id)).toBe(true);
      const { data } = await b.client.from(table).select('*').eq('user_id', a.id);
      expect(data).toEqual([]);
    });

    it('impede escrita direta de outro usuário', async () => {
      const sample = samples.get(table)!;
      for (const row of [sample, ...(inserts(a)[table] ?? [])]) {
        expect((await b.client.from(table).insert(row)).error).not.toBeNull();
      }
      const updated = await b.client.from(table).update(patches[table]).eq('user_id', a.id).select();
      expect(updated.data ?? []).toEqual([]);
      const deleted = await b.client.from(table).delete().eq('user_id', a.id).select();
      expect(deleted.data ?? []).toEqual([]);
      expect(snapshot(a.id)).toBe(before);
    });
  });

  it('impede transferir linhas para outra conta', async () => {
    for (const table of TABLES) {
      await b.client.from(table).update({ user_id: a.id }).eq('user_id', b.id);
    }
    expect(snapshot(a.id)).toBe(before);
  });

  it.each([...denied, ...ignored, ...ownOnly])('%s recusa o visitante', async (fn, args) => {
    const { error } = await visitor.rpc(fn, args(a, b));
    expect(error?.code).toBe('42501');
  });

  it.each(denied)('%s recusa dados de outro usuário', async (fn, args) => {
    const { error, data } = await b.client.rpc(fn, args(a, b));
    expect(error, JSON.stringify(data)).not.toBeNull();
    expect(error!.code).not.toMatch(/^PGRST/);
  });

  it.each(ignored)('%s ignora dados de outro usuário', async (fn, args) => {
    await b.client.rpc(fn, args(a, b));
    expect(snapshot(a.id)).toBe(before);
  });

  it('leituras e restauração ficam restritas à própria conta', async () => {
    for (const [fn, args] of ownOnly.filter(([name]) => name !== 'delete_own_account')) {
      const result = JSON.stringify(await call(b.client, fn, args(a, b)));
      for (const id of [a.plan, a.timer, a.session, a.review]) expect(result).not.toContain(id);
    }
    expect(snapshot(a.id)).toBe(before);
  });

  it('recusa funções internas', async () => {
    for (const [fn, args] of [
      ['lock_own_topic', { p_topic_id: b.topic }],
      ['lock_own_review', { p_id: b.review }],
      ['restored_id', { p_seed: 'x', p_kind: 'plan', p_id: b.plan }],
    ] as const) {
      expect((await b.client.rpc(fn, args)).error?.code).toBe('42501');
    }
  });

  it('aceita as mesmas chamadas quando feitas pelo dono', async () => {
    await call(a.client, 'reorder_cycle_items', { p_plan_id: a.plan, p_round_number: 1, p_items: [...a.blocks].reverse() });
    await call(a.client, 'complete_topic', completeTopic(a));
    await call(a.client, 'update_review', { p_id: a.review, p_version: 1, p_due_on: day(20) });
    await call(a.client, 'record_study_session', record(a));
    await call(b.client, 'recalculate_cycle', { ...recalc(b), p_blocks: blockArgs([b.subject, b.otherSubject, b.otherSubject]) });
  });
});
