import { validateSubjectInput, validateTopicName } from '@/modules/subjects/services/subject-rules';
import type { CalendarDate, PlanModel, PlanModelSubject } from '../types';
import { exceedsBytes, limitErrors } from './input-limits';
import { formatExamDate, isExamDatePast, validatePlanInput } from './plan-rules';

// Acima do maior modelo válido (40 × 150 Tópicos de 200 caracteres).
export const MAX_PLAN_MODEL_BYTES = 10 * 1024 * 1024;
export const PLAN_MODEL_TOO_LARGE = 'O Modelo de plano passa do limite de 10 MB.';

const MAX_SUBJECTS = 40;
const MAX_TOPICS = 150;
const LABEL_MAX_LENGTH = 60;
const INVALID_TEXT = 'O texto contém caracteres inválidos.';

export type PlanModelValidation =
  | { valid: true; model: PlanModel; warnings: string[] }
  | { valid: false; errors: string[] };

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const asText = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const asNumber = (value: unknown) => (typeof value === 'number' ? value : Number.NaN);

// O PostgreSQL recusa o caractere nulo e metades soltas de pares substitutos.
const isStorable = (text: string) =>
  !text.includes('\u0000') && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text);

function stripCodeFence(raw: string): string {
  const text = raw.trim();
  const open = /^```[a-z]*/i.exec(text);
  const closed = open && text.length >= open[0].length + 3 && text.endsWith('```');
  return closed ? text.slice(open[0].length, -3).trim() : text;
}

function validateTopics(value: unknown, label: string, errors: string[]): string[] {
  if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) {
    errors.push(`${label}: A Disciplina precisa ter pelo menos um Tópico.`);
    return [];
  }
  if (!Array.isArray(value)) {
    errors.push(`${label}: Os Tópicos devem ser uma lista.`);
    return [];
  }
  if (value.length > MAX_TOPICS) {
    errors.push(`${label}: A Disciplina deve ter no máximo ${MAX_TOPICS} Tópicos.`);
    return [];
  }
  return value.map((item: unknown, index) => {
    const topic = asText(item);
    const result = validateTopicName(topic);
    const error = !result.valid ? result.error : isStorable(topic) ? null : INVALID_TEXT;
    if (error) errors.push(`${label}, Tópico ${index + 1}: ${error}`);
    return topic;
  });
}

function validateSubjects(value: unknown, errors: string[]): PlanModelSubject[] {
  const list: unknown[] = Array.isArray(value) ? value : [];
  if (list.length === 0 || list.length > MAX_SUBJECTS) {
    errors.push(`O Modelo de plano deve ter de 1 a ${MAX_SUBJECTS} Disciplinas.`);
    return [];
  }
  const seen = new Set<string>();
  return list.flatMap((item, index) => {
    if (!isObject(item)) {
      errors.push(`Disciplina ${index + 1}: A Disciplina deve ser um objeto.`);
      return [];
    }
    const subject = {
      name: asText(item.name),
      weight: asNumber(item.weight),
      difficulty: asNumber(item.difficulty),
    };
    const chars = [...subject.name.slice(0, LABEL_MAX_LENGTH * 2 + 2)];
    const shortName =
      chars.length > LABEL_MAX_LENGTH
        ? `${chars.slice(0, LABEL_MAX_LENGTH).join('')}…`
        : subject.name;
    const label = `Disciplina ${index + 1}${shortName ? ` (${shortName})` : ''}`;

    const result = validateSubjectInput(subject);
    const found = result.valid ? {} : result.errors;
    const key = subject.name.toLowerCase();
    let nameError = found.name ?? (isStorable(subject.name) ? undefined : INVALID_TEXT);
    if (!nameError && seen.has(key)) nameError = 'Já existe outra Disciplina com este nome.';
    seen.add(key);
    for (const error of [nameError, found.weight, found.difficulty]) {
      if (error) errors.push(`${label}: ${error}`);
    }
    return [{ ...subject, topics: validateTopics(item.topics, label, errors) }];
  });
}

export function pastExamDateWarning(examDate: CalendarDate | null, today: CalendarDate) {
  return examDate && isExamDatePast(examDate, today)
    ? `A data da prova (${formatExamDate(examDate)}) já passou. Você ainda pode criar o Plano.`
    : null;
}

export function validatePlanModel(value: unknown, today?: CalendarDate): PlanModelValidation {
  if (!isObject(value)) {
    return {
      valid: false,
      errors: ['O JSON deve conter um objeto com os dados do Modelo de plano.'],
    };
  }
  if (value.format === 'planejador-estudos-ti/export') {
    return {
      valid: false,
      errors: ['Este arquivo é uma Exportação. Restaure-o em Perfil → Exportação e restauração.'],
    };
  }
  const errors: string[] = [];
  if (value.schema_version !== 1) errors.push('A versão do formato (schema_version) deve ser 1.');

  const name = asText(value.name);
  const rawDate = value.exam_date ?? null;
  const examDate = typeof rawDate === 'string' ? rawDate : null;
  const plan = validatePlanInput({ name, examDate });
  const found = plan.valid ? {} : plan.errors;
  const nameError = found.name ?? (isStorable(name) ? undefined : INVALID_TEXT);
  if (nameError) errors.push(nameError);
  if (rawDate !== null && (!examDate || found.examDate)) {
    errors.push('A data da prova deve ser uma data válida no formato AAAA-MM-DD, ou null.');
  }

  const subjects = validateSubjects(value.subjects, errors);
  if (errors.length > 0) return { valid: false, errors: limitErrors(errors) };

  const warning = today ? pastExamDateWarning(examDate, today) : null;
  return {
    valid: true,
    model: { schema_version: 1, name, exam_date: examDate, subjects },
    warnings: warning ? [warning] : [],
  };
}

export function parsePlanModel(raw: string, today: CalendarDate): PlanModelValidation {
  if (exceedsBytes(raw, MAX_PLAN_MODEL_BYTES)) {
    return { valid: false, errors: [PLAN_MODEL_TOO_LARGE] };
  }
  const text = stripCodeFence(raw);
  if (!text) {
    return { valid: false, errors: ['Cole o JSON do Modelo de plano ou envie um arquivo .json.'] };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return {
      valid: false,
      errors: ['O texto não é um JSON válido. Confira se ele foi copiado por inteiro.'],
    };
  }
  return validatePlanModel(value, today);
}
