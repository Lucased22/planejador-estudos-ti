import { todayInTimezone } from '@/modules/plans/services/plan-rules';
import type { CalendarDate } from '@/modules/plans/types';
import type { Subject } from '@/modules/subjects/types';
import type { AvailabilityInput, PlannedBlock, Schedule } from '../types';
import { pendingBlocks } from './block-rules';
import { generateRound, toCycleSubjects } from './cycle-rules';

const FORECAST_DAYS = 7;
const MIN_QUESTIONS_MINUTES = 10;
const DAY_MS = 86_400_000;
// Limita o custo do cálculo para datas de prova muito distantes.
const MAX_DEADLINE_DAYS = 3660;

export interface ForecastReview {
  id: string;
  dueDate: CalendarDate;
  label: string;
}

export type ForecastItem =
  | { kind: 'review'; review: ForecastReview; minutes: number }
  | ({ kind: 'block' | 'questions' } & PlannedBlock);

export interface ForecastDay {
  date: CalendarDate;
  items: ForecastItem[];
}

export interface ForecastInput extends AvailabilityInput {
  /** Blocos pendentes da Volta atual, em ordem. */
  blocks: PlannedBlock[];
  /** Volta repetida depois que os Blocos pendentes acabam. */
  nextRound: PlannedBlock[];
  reviews: ForecastReview[];
  now: Date;
  timezone: string;
  examDate: CalendarDate | null;
  pendingTopics: { subjectId: string; count: number }[];
  days?: number;
}

export interface Forecast {
  today: CalendarDate;
  days: ForecastDay[];
  /** Maior duração entre os Blocos previstos. */
  referenceMinutes: number;
  shortDays: { weekday: number; minutes: number }[];
  /** Duração do primeiro Bloco que não cabe em nenhum dia. */
  blockedMinutes: number | null;
  shortfall: { subjectId: string; missing: number }[];
}

const toTime = (date: CalendarDate) => Date.parse(`${date}T00:00:00Z`);

export function buildForecast(input: ForecastInput): Forecast {
  const { blocks, nextRound, minutes, blockMinutes, reviewMinutes, examDate } = input;
  const today = todayInTimezone(input.timezone, input.now);
  const start = toTime(today);
  const daysToExam = examDate && examDate > today ? (toTime(examDate) - start) / DAY_MS : null;
  const horizon = input.days ?? FORECAST_DAYS;
  const visibleDays = daysToExam === null ? horizon : Math.min(horizon, daysToExam);
  const deadlineDays = Math.min(daysToExam ?? 0, MAX_DEADLINE_DAYS);

  const reviews = [...input.reviews].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  let reviewIndex = 0;
  let blockIndex = 0;
  const upcoming = (): PlannedBlock | undefined =>
    blockIndex < blocks.length
      ? blocks[blockIndex]
      : nextRound[(blockIndex - blocks.length) % nextRound.length];

  const days: ForecastDay[] = [];
  const scheduled = new Map<string, number>();

  for (let offset = 0; offset < Math.max(visibleDays, deadlineDays); offset++) {
    const time = new Date(start + offset * DAY_MS);
    const weekday = (time.getUTCDay() + 6) % 7;
    let free = minutes[weekday];
    if (free <= 0) continue;
    const date = time.toISOString().slice(0, 10);
    const items: ForecastItem[] = [];

    // A primeira Revisão do dia entra mesmo sem caber, para a fila não parar.
    while (reviewIndex < reviews.length && reviews[reviewIndex].dueDate <= date) {
      if (items.length > 0 && free < reviewMinutes) break;
      items.push({ kind: 'review', review: reviews[reviewIndex++], minutes: reviewMinutes });
      free -= reviewMinutes;
    }

    let block = upcoming();
    while (block && block.minutes <= free) {
      items.push({ kind: 'block', subjectId: block.subjectId, minutes: block.minutes });
      free -= block.minutes;
      blockIndex++;
      if (offset < deadlineDays) {
        scheduled.set(block.subjectId, (scheduled.get(block.subjectId) ?? 0) + 1);
      }
      block = upcoming();
    }
    if (block && free >= MIN_QUESTIONS_MINUTES) {
      items.push({ kind: 'questions', subjectId: block.subjectId, minutes: free });
    }
    if (offset < visibleDays && items.length > 0) days.push({ date, items });
  }

  const queue = [...blocks, ...nextRound];
  const longestDay = Math.max(...minutes);
  const blocked = longestDay > 0 ? queue.find((b) => b.minutes > longestDay) : undefined;
  const referenceMinutes =
    queue.length > 0 ? Math.max(...queue.map((b) => b.minutes)) : blockMinutes;

  return {
    today,
    days,
    referenceMinutes,
    shortDays: minutes.flatMap((value, weekday) =>
      value > 0 && value < referenceMinutes ? [{ weekday, minutes: value }] : [],
    ),
    blockedMinutes: blocked?.minutes ?? null,
    shortfall:
      daysToExam === null
        ? []
        : input.pendingTopics
            .map(({ subjectId, count }) => ({
              subjectId,
              missing: count - (scheduled.get(subjectId) ?? 0),
            }))
            .filter(({ missing }) => missing > 0),
  };
}

export function forecastForPlan(
  { availability, round }: Schedule,
  subjects: Subject[],
  examDate: CalendarDate | null,
  now: Date,
  timezone: string,
): Forecast | null {
  if (!availability || !round) return null;
  const next = generateRound(
    toCycleSubjects(subjects),
    availability.minutes,
    availability.blockMinutes,
  );
  return buildForecast({
    ...availability,
    blocks: pendingBlocks(round.blocks),
    nextRound: next.ok ? next.blocks : [],
    // As Revisões entram na #13.
    reviews: [],
    now,
    timezone,
    examDate,
    pendingTopics: subjects
      .filter((subject) => subject.isActive)
      .map((subject) => ({
        subjectId: subject.id,
        count: subject.topics.filter((topic) => topic.status === 'pending').length,
      })),
  });
}

export function formatForecastDate(date: CalendarDate): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'UTC',
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
  }).format(toTime(date));
}
