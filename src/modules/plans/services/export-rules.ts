import { validateIntervals } from '@/modules/reviews/services/review-rules';
import { validateAvailability } from '@/modules/scheduling/services/cycle-rules';
import type { DataExport } from '../types';
import { exceedsBytes, limitErrors, MAX_VISIBLE_ERRORS } from './input-limits';
import { isCalendarDate } from './plan-rules';

export const EXPORT_FORMAT = 'planejador-estudos-ti/export';
export const MAX_EXPORT_BYTES = 20 * 1024 * 1024;
export const EXPORT_TOO_LARGE = 'O arquivo passa do limite de 20 MB.';
const MAX_INT = 1_000_000;

export type ExportValidation = { valid: true; data: DataExport } | { valid: false; errors: string[] };

type Obj = Record<string, unknown>;
type Check = (value: unknown) => boolean;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const uuid: Check = (v) =>
  typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const name: Check = (v) =>
  typeof v === 'string' &&
  v === v.replace(/^ +| +$/g, '') &&
  !v.includes('\u0000') &&
  [...v].length >= 1 &&
  [...v].length <= 200;
const date: Check = (v) => typeof v === 'string' && isCalendarDate(v);
const timestamp: Check = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(v) &&
  isCalendarDate(v.slice(0, 10)) &&
  !Number.isNaN(Date.parse(v));
const bool: Check = (v) => typeof v === 'boolean';
const int =
  (min: number, max = MAX_INT): Check =>
  (v) =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const oneOf =
  (...options: string[]): Check =>
  (v) =>
    options.includes(v as string);
const optional =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const status = oneOf('pending', 'completed', 'dismissed');

class Validator {
  errors: string[] = [];
  total = 0;
  fail(path: string, message = 'valor inválido') {
    this.total += 1;
    if (this.errors.length < MAX_VISIBLE_ERRORS) this.errors.push(`${path}: ${message}.`);
  }

  fields(value: unknown, path: string, schema: Record<string, Check>): value is Obj {
    if (!isObj(value)) {
      this.fail(path, 'deve ser um objeto');
      return false;
    }
    const wrong = Object.keys(schema).filter((key) => !schema[key](value[key]));
    wrong.forEach((key) => this.fail(`${path}.${key}`));
    return wrong.length === 0;
  }

  list(value: unknown, path: string, schema: Record<string, Check>, each: (item: Obj, at: string) => void) {
    if (!Array.isArray(value)) {
      this.fail(path, 'deve ser uma lista');
      return;
    }
    const ids = new Set<unknown>();
    value.forEach((item, i) => {
      const at = `${path}[${i + 1}]`;
      if (!this.fields(item, at, { id: uuid, ...schema })) return;
      if (ids.has(item.id)) this.fail(`${at}.id`, 'identificador repetido');
      ids.add(item.id);
      each(item, at);
    });
  }

  unique(seen: Set<string>, key: string, path: string) {
    if (seen.has(key)) this.fail(path, 'item repetido');
    seen.add(key);
  }
}

function checkPlan(v: Validator, plan: Obj, path: string) {
  if (plan.is_active && plan.archived_at !== null) {
    v.fail(`${path}.is_active`, 'um Plano arquivado não pode estar ativo');
  }
  const a = plan.availability;
  if (a !== null) {
    const at = `${path}.availability`;
    if (v.fields(a, at, { minutes: Array.isArray, block_minutes: int(1), review_minutes: int(1) })) {
      const minutes = a.minutes as number[];
      const result = validateAvailability({
        minutes,
        blockMinutes: a.block_minutes as number,
        reviewMinutes: a.review_minutes as number,
      });
      if (minutes.length !== 7 || !result.valid) v.fail(at);
    }
  }
  const intervals = plan.review_intervals;
  if (intervals !== null && (!Array.isArray(intervals) || validateIntervals(intervals))) {
    v.fail(`${path}.review_intervals`);
  }

  const subjects = new Set<unknown>();
  const subjectNames = new Set<string>();
  const topicOwner = new Map<unknown, unknown>();
  v.list(
    plan.subjects,
    `${path}.subjects`,
    { name, weight: int(1, 5), difficulty: int(1, 3), is_active: bool },
    (s, at) => {
      subjects.add(s.id);
      // Só iguala letras ASCII; as demais diferenças de caixa ficam com o índice do banco.
      const key = (s.name as string).replace(/[A-Z]/g, (c) => c.toLowerCase());
      v.unique(subjectNames, key, `${at}.name`);
      v.list(s.topics, `${at}.topics`, { name, status }, (t, topicAt) => {
        if (topicOwner.has(t.id)) v.fail(`${topicAt}.id`, 'identificador repetido');
        topicOwner.set(t.id, s.id);
      });
    },
  );
  const subject: Check = (id) => subjects.has(id);
  const checkTopic = (item: Obj, at: string) => {
    if (item.topic_id !== null && topicOwner.get(item.topic_id) !== item.subject_id) {
      v.fail(`${at}.topic_id`, 'Tópico não encontrado nesta Disciplina');
    }
  };

  const blocks = new Set<unknown>();
  const slots = new Set<string>();
  const pendingRounds = new Set<number>();
  let lastRound = 0;
  v.list(
    plan.cycle_items,
    `${path}.cycle_items`,
    {
      subject_id: subject,
      round_number: int(1),
      position: int(1),
      duration_minutes: int(1, 240),
      status: oneOf('pending', 'completed'),
    },
    (b, at) => {
      blocks.add(b.id);
      v.unique(slots, `${b.round_number}:${b.position}`, `${at}.position`);
      lastRound = Math.max(lastRound, b.round_number as number);
      if (b.status === 'pending') pendingRounds.add(b.round_number as number);
    },
  );
  if ([...pendingRounds].some((round) => round < lastRound)) {
    v.fail(`${path}.cycle_items`, 'só a última Volta pode ter Blocos pendentes');
  }

  const sessions = new Set<unknown>();
  v.list(
    plan.study_sessions,
    `${path}.study_sessions`,
    {
      subject_id: subject,
      topic_id: optional(uuid),
      cycle_item_id: optional((id) => blocks.has(id)),
      type: oneOf('theory', 'questions', 'review', 'mock_exam'),
      studied_on: date,
      duration_minutes: int(1, 1440),
      questions_answered: optional(int(1, 10000)),
      questions_correct: optional(int(0, 10000)),
      created_at: timestamp,
    },
    (s, at) => {
      sessions.add(s.id);
      checkTopic(s, at);
      const answered = s.questions_answered as number | null;
      const correct = s.questions_correct as number | null;
      if ((answered === null) !== (correct === null) || (correct ?? 0) > (answered ?? 0)) {
        v.fail(`${at}.questions_correct`);
      }
    },
  );

  const completions = new Map<unknown, unknown>();
  v.list(
    plan.topic_completions,
    `${path}.topic_completions`,
    { subject_id: subject, topic_id: uuid, completed_on: date },
    (c, at) => {
      completions.set(c.id, c.topic_id);
      checkTopic(c, at);
    },
  );

  const reviews = new Set<string>();
  v.list(
    plan.reviews,
    `${path}.reviews`,
    {
      subject_id: subject,
      topic_id: uuid,
      completion_id: uuid,
      interval_days: int(1, 365),
      due_on: date,
      status,
      session_id: optional((id) => sessions.has(id)),
    },
    (r, at) => {
      checkTopic(r, at);
      if (completions.get(r.completion_id) !== r.topic_id) {
        v.fail(`${at}.completion_id`, 'conclusão do Tópico não encontrada');
      }
      v.unique(reviews, `${r.completion_id}:${r.interval_days}`, at);
    },
  );
}

const invalid = (...errors: string[]): ExportValidation => ({ valid: false, errors });

export function parseExport(text: string): ExportValidation {
  if (exceedsBytes(text, MAX_EXPORT_BYTES)) return invalid(EXPORT_TOO_LARGE);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return invalid('O arquivo não contém um JSON válido.');
  }
  if (!isObj(raw) || raw.format !== EXPORT_FORMAT) {
    return invalid(
      isObj(raw) && Array.isArray(raw.subjects)
        ? 'Este arquivo parece um Modelo de plano. Use "Importar modelo" ao criar um Plano.'
        : 'Este arquivo não é uma Exportação do Planejador de Estudos TI.',
    );
  }
  if (raw.schema_version !== 1) {
    return invalid('Versão da Exportação não suportada. A versão aceita é 1.');
  }
  if (Array.isArray(raw.plans) && raw.plans.length === 0) {
    return invalid('Esta Exportação não contém nenhum Plano.');
  }

  const v = new Validator();
  if (!timestamp(raw.exported_at)) v.fail('exported_at');
  if (raw.profile !== null) {
    v.fields(raw.profile, 'profile', {
      timezone: (tz) => typeof tz === 'string' && tz.length > 0 && tz.length <= 100,
    });
  }
  v.list(
    raw.plans,
    'plans',
    { name, exam_date: optional(date), is_active: bool, archived_at: optional(timestamp), created_at: timestamp },
    (plan, at) => checkPlan(v, plan, at),
  );
  return v.errors.length > 0 ? invalid(...limitErrors(v.errors, v.total)) : { valid: true, data: raw as unknown as DataExport };
}

export function summarizeExport({ plans }: DataExport) {
  const sum = (count: (plan: DataExport['plans'][number]) => number) =>
    plans.reduce((total, plan) => total + count(plan), 0);
  return {
    plans: plans.length,
    archived: sum((plan) => (plan.archived_at ? 1 : 0)),
    subjects: sum((plan) => plan.subjects.length),
    sessions: sum((plan) => plan.study_sessions.length),
    reviews: sum((plan) => plan.reviews.length),
  };
}
