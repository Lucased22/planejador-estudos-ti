import { isCalendarDate } from '@/modules/plans/services/plan-rules';
import type { CalendarDate } from '@/modules/plans/types';
import type { Review, ScheduledReview, TopicCompletion } from '../types';

export const DEFAULT_INTERVALS = [1, 7, 30];
export const MAX_INTERVALS = 10;
export const MAX_INTERVAL_DAYS = 365;

export function addDays(date: CalendarDate, days: number): CalendarDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export function scheduleReviews(
  completion: TopicCompletion,
  intervals: number[],
  idFor: (intervalDays: number) => string,
): ScheduledReview[] {
  return intervals.map((intervalDays) => ({
    id: idFor(intervalDays),
    completionId: completion.id,
    topicId: completion.topicId,
    subjectId: completion.subjectId,
    intervalDays,
    dueDate: addDays(completion.completedOn, intervalDays),
  }));
}

export function earliestPostponement(dueDate: CalendarDate, today: CalendarDate): CalendarDate {
  return addDays(dueDate > today ? dueDate : today, 1);
}

export function postponeReview<T extends Pick<Review, 'id' | 'dueDate'>>(
  reviews: T[],
  id: string,
  dueDate: CalendarDate,
  today: CalendarDate,
): { ok: true; reviews: T[] } | { ok: false; error: string } {
  const target = reviews.find((review) => review.id === id);
  if (!target) return { ok: false, error: 'Revisão não encontrada.' };
  if (!isCalendarDate(dueDate)) return { ok: false, error: 'Informe uma data válida.' };
  if (dueDate < earliestPostponement(target.dueDate, today)) {
    return { ok: false, error: 'Escolha uma data depois de hoje e do vencimento atual.' };
  }
  return {
    ok: true,
    reviews: reviews.map((review) => (review === target ? { ...review, dueDate } : review)),
  };
}

export function groupReviews<T extends Pick<Review, 'dueDate' | 'status'>>(
  reviews: T[],
  today: CalendarDate,
) {
  const pending = reviews
    .filter((review) => review.status === 'pending')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return {
    overdue: pending.filter((review) => review.dueDate < today),
    today: pending.filter((review) => review.dueDate === today),
    upcoming: pending.filter((review) => review.dueDate > today),
  };
}

export function validateIntervals(intervals: number[]): string | null {
  if (intervals.length === 0 || intervals.length > MAX_INTERVALS) {
    return `Informe de 1 a ${MAX_INTERVALS} intervalos.`;
  }
  if (intervals.some((d) => !Number.isInteger(d) || d < 1 || d > MAX_INTERVAL_DAYS)) {
    return `Cada intervalo deve ser um número inteiro de 1 a ${MAX_INTERVAL_DAYS} dias.`;
  }
  return new Set(intervals).size < intervals.length ? 'Não repita intervalos.' : null;
}

export function parseIntervals(
  text: string,
): { ok: true; intervals: number[] } | { ok: false; error: string } {
  const intervals = text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map((part) => (/^\d+$/.test(part) ? Number(part) : Number.NaN));
  const error = validateIntervals(intervals);
  return error ? { ok: false, error } : { ok: true, intervals: intervals.sort((a, b) => a - b) };
}
