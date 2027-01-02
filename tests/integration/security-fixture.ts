import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { assertLocalSupabaseUrl } from './local-supabase-url';

export const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
export const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';
if (SUPABASE_ANON_KEY) assertLocalSupabaseUrl(SUPABASE_URL);

export const PASSWORD = 'senha-segura-123';

export const TABLES = [
  'user_profiles',
  'study_plans',
  'subjects',
  'topics',
  'weekly_availability',
  'cycle_items',
  'study_sessions',
  'timer_state',
  'review_settings',
  'topic_completions',
  'reviews',
] as const;

export type Row = Record<string, unknown>;

export interface TestUser {
  client: SupabaseClient;
  id: string;
  email: string;
}

export function sql(statement: string): string {
  return execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_planejador-estudos-ti', 'psql', '-U', 'postgres', '-At', '-q', '-v', 'ON_ERROR_STOP=1'],
    { input: statement, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim();
}

export const newClient = () =>
  createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export async function newUser(): Promise<TestUser> {
  const client = newClient();
  const email = `seguranca-${randomUUID()}@exemplo.com`;
  const { data, error } = await client.auth.signUp({ email, password: PASSWORD });
  if (error || !data.user) throw error ?? new Error('Conta não criada.');
  sql(`insert into public.user_profiles (user_id, timezone) values ('${data.user.id}', 'UTC')`);
  return { client, id: data.user.id, email };
}

export const day = (offset = 0) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

export async function call(client: SupabaseClient, fn: string, args: Row = {}) {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.code} ${error.message}`);
  return data as unknown;
}

export async function rows(client: SupabaseClient, table: string): Promise<Row[]> {
  const { data, error } = await client.from(table).select('*');
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as Row[];
}

export function snapshot(userId: string): string {
  return sql(
    TABLES.map(
      (t) => `select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), '[]') from public.${t} x where user_id = '${userId}';`,
    ).join('\n'),
  );
}

export function exportedPlan(name = 'Plano') {
  const [s1, s2, t1, t2, t3, b1, b2, b3, c1] = Array.from({ length: 9 }, () => randomUUID());
  return {
    id: randomUUID(),
    name,
    exam_date: null as string | null,
    is_active: true,
    archived_at: null as string | null,
    created_at: '2026-01-01T00:00:00Z',
    availability: { minutes: [150, 0, 0, 0, 0, 0, 0], block_minutes: 50, review_minutes: 30 },
    review_intervals: [1, 7],
    subjects: [
      {
        id: s1, name: 'Redes', weight: 4, difficulty: 2, is_active: true,
        topics: [
          { id: t1, name: 'OSI', status: 'completed' },
          { id: t2, name: 'TCP', status: 'pending' },
        ],
      },
      {
        id: s2, name: 'SQL', weight: 2, difficulty: 2, is_active: true,
        topics: [{ id: t3, name: 'Join', status: 'pending' }],
      },
    ],
    cycle_items: [s1, s2, s1].map((subject_id, i) => ({
      id: [b1, b2, b3][i], subject_id, round_number: 1, position: i + 1,
      duration_minutes: 50, status: 'pending',
    })),
    study_sessions: [{
      id: randomUUID(), subject_id: s1, topic_id: t1, cycle_item_id: null as string | null,
      type: 'theory', studied_on: day(-2), duration_minutes: 30,
      questions_answered: null, questions_correct: null, created_at: '2026-01-02T00:00:00Z',
    }],
    topic_completions: [{ id: c1, subject_id: s1, topic_id: t1, completed_on: day(-1) }],
    reviews: [1, 7].map((interval_days) => ({
      id: randomUUID(), subject_id: s1, topic_id: t1, completion_id: c1, interval_days,
      due_on: day(interval_days - 1), status: 'pending', session_id: null as string | null,
    })),
  };
}

export interface Seeded extends TestUser {
  plan: string;
  archived: string;
  subjects: { id: string; version: number }[];
  subject: string;
  otherSubject: string;
  doneTopic: string;
  topic: string;
  otherTopic: string;
  blocks: { id: string; version: number }[];
  session: string;
  completion: string;
  review: string;
  timer: string;
}

export async function seedUser({ timer = true } = {}): Promise<Seeded> {
  const user = await newUser();
  const { client } = user;
  await call(client, 'restore_user_data', { p_restore_id: randomUUID(), p_plans: [exportedPlan()] });
  const archived = randomUUID();
  await call(client, 'create_study_plan', { p_id: archived, p_name: 'Arquivado' });
  await call(client, 'archive_study_plan', { p_id: archived, p_version: 1 });

  const find = (list: Row[], name: string) => String(list.find((r) => r.name === name)!.id);
  const ref = (r: Row) => ({ id: String(r.id), version: Number(r.version) });
  const plans = await rows(client, 'study_plans');
  const subjects = await rows(client, 'subjects');
  const topics = await rows(client, 'topics');
  const blocks = (await rows(client, 'cycle_items')).sort((a, b) => Number(a.position) - Number(b.position));
  const plan = find(plans, 'Plano');
  const timerId = randomUUID();
  if (timer) {
    await call(client, 'start_study_timer', { p_id: timerId, p_plan_id: plan, p_cycle_item_id: blocks[0].id });
    await call(client, 'set_study_timer_paused', { p_id: timerId, p_version: 1, p_paused: true });
  }
  return {
    ...user,
    plan,
    archived,
    subjects: subjects.map(ref),
    subject: find(subjects, 'Redes'),
    otherSubject: find(subjects, 'SQL'),
    doneTopic: find(topics, 'OSI'),
    topic: find(topics, 'TCP'),
    otherTopic: find(topics, 'Join'),
    blocks: blocks.map(ref),
    session: String((await rows(client, 'study_sessions'))[0].id),
    completion: String((await rows(client, 'topic_completions'))[0].id),
    review: String((await rows(client, 'reviews'))[0].id),
    timer: timerId,
  };
}

export const sessionArgs = () => ({
  p_topic_id: null,
  p_type: 'theory',
  p_studied_on: day(0),
  p_duration_minutes: 20,
  p_questions_answered: null,
  p_questions_correct: null,
});

export const reviewArgs = (intervals = [1, 7], offset = 0) =>
  intervals.map((i) => ({ id: randomUUID(), interval_days: i, due_on: day(offset + i) }));

export const blockArgs = (subjects: string[], minutes = 50) =>
  subjects.map((subject_id) => ({ subject_id, duration_minutes: minutes }));
