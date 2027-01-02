import { isCalendarDate } from '@/modules/plans/services/plan-rules';
import type { CalendarDate } from '@/modules/plans/types';
import type { SessionInput, SessionType } from '../types';

export const SESSION_TYPE_LABELS: Record<SessionType, string> = {
  theory: 'Teoria',
  questions: 'Questões externas',
  review: 'Revisão',
  mock_exam: 'Simulado',
};

export const MAX_SESSION_MINUTES = 1440;
export const MAX_QUESTIONS = 10000;

export type SessionErrors = Partial<Record<keyof SessionInput, string>>;
export type SessionValidation =
  | { valid: true; value: SessionInput }
  | { valid: false; errors: SessionErrors };

const within = (value: number | null, min: number, max: number) =>
  value !== null && Number.isInteger(value) && value >= min && value <= max;

export function validateSession(input: SessionInput, today: CalendarDate): SessionValidation {
  const errors: SessionErrors = {};
  if (!input.subjectId) errors.subjectId = 'Escolha uma Disciplina.';
  if (!Object.prototype.hasOwnProperty.call(SESSION_TYPE_LABELS, input.type)) errors.type = 'Escolha o tipo da Sessão.';

  if (!isCalendarDate(input.date)) {
    errors.date = 'Informe uma data válida.';
  } else if (input.date > today) {
    errors.date = 'A data não pode estar no futuro.';
  }
  if (!within(input.minutes, 1, MAX_SESSION_MINUTES)) {
    errors.minutes = `A duração deve ser um número inteiro de 1 a ${MAX_SESSION_MINUTES} minutos.`;
  }

  const { answered, correct } = input;
  if (answered !== null || correct !== null) {
    if (!within(answered, 1, MAX_QUESTIONS)) {
      errors.answered = `As respondidas devem ser um número inteiro de 1 a ${MAX_QUESTIONS}.`;
    } else if (!within(correct, 0, answered!)) {
      errors.correct = `As corretas devem ser um número inteiro de 0 a ${answered}.`;
    }
  }
  return Object.keys(errors).length > 0 ? { valid: false, errors } : { valid: true, value: input };
}

export function remainingMinutes(blockMinutes: number, studied: number): number {
  return within(studied, 1, MAX_SESSION_MINUTES) ? Math.max(0, blockMinutes - studied) : 0;
}

type Totals = Pick<SessionInput, 'minutes' | 'answered' | 'correct'>;

export function summarizeSessions(sessions: Totals[]) {
  return sessions.reduce<{ minutes: number; answered: number; correct: number }>(
    (sum, item) => ({
      minutes: sum.minutes + item.minutes,
      answered: sum.answered + (item.answered ?? 0),
      correct: sum.correct + (item.correct ?? 0),
    }),
    { minutes: 0, answered: 0, correct: 0 },
  );
}

export function describeAccuracy(answered: number, correct: number): string {
  return answered === 0 ? 'sem dados' : `${Math.round((correct / answered) * 100)}%`;
}
