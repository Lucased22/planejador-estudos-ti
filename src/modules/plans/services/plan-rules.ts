import type { CalendarDate, PlanInput } from '../types';

export const PLAN_NAME_MAX_LENGTH = 200;

export type PlanErrors = Partial<Record<keyof PlanInput, string>>;

export type PlanValidation =
  | { valid: true; value: PlanInput }
  | { valid: false; errors: PlanErrors };

function parseCalendarDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    return null;
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return null;
  }
  return date;
}

export const isCalendarDate = (value: string) => parseCalendarDate(value) !== null;

export function validatePlanInput(input: PlanInput): PlanValidation {
  const name = input.name.trim();
  const examDate = input.examDate || null;
  const errors: PlanErrors = {};

  if (!name) {
    errors.name = 'Informe o nome do Plano.';
  } else if ([...name].length > PLAN_NAME_MAX_LENGTH) {
    errors.name = `O nome do Plano deve ter no máximo ${PLAN_NAME_MAX_LENGTH} caracteres.`;
  }
  if (examDate && !parseCalendarDate(examDate)) {
    errors.examDate = 'Informe uma data da prova válida.';
  }

  return Object.keys(errors).length > 0
    ? { valid: false, errors }
    : { valid: true, value: { name, examDate } };
}

export const DELETION_NAME_MISMATCH = 'Digite o nome do Plano exatamente como aparece.';

export const confirmsDeletion = (name: string, typed: string) => typed === name;

export function todayInTimezone(timezone: string, now: Date): CalendarDate {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function isExamDatePast(examDate: CalendarDate | null, today: CalendarDate): boolean {
  return Boolean(examDate && parseCalendarDate(examDate) && examDate < today);
}

export function formatExamDate(examDate: CalendarDate): string {
  const date = parseCalendarDate(examDate);
  if (!date) {
    return examDate;
  }
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'UTC',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}
