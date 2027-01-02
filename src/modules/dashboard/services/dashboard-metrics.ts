import { todayInTimezone } from '@/modules/plans/services/plan-rules';
import type { CalendarDate } from '@/modules/plans/types';
import { addDays, groupReviews } from '@/modules/reviews/services/review-rules';
import type { Review } from '@/modules/reviews/types';
import { weeklyMinutes } from '@/modules/scheduling/services/cycle-rules';
import {
  SESSION_TYPE_LABELS,
  describeAccuracy,
  summarizeSessions,
} from '@/modules/study-sessions/services/session-rules';
import type { SessionInput, SessionType } from '@/modules/study-sessions/types';

export const MIN_QUESTIONS = 20;

export type DashboardPeriod = 'week' | 'all';

export interface DashboardInput {
  sessions: SessionInput[];
  reviews: Pick<Review, 'dueDate' | 'status'>[];
  /** Minutos por dia, de segunda a domingo. */
  availability: number[] | null;
  /** Disciplinas na ordem de cadastro. */
  subjectIds: string[];
  now: Date;
  timezone: string;
  /** Período da distribuição do tempo. */
  period: DashboardPeriod;
}

export interface SubjectAccuracy {
  subjectId: string;
  answered: number;
  correct: number;
  /** Nulo abaixo do mínimo de questões. */
  ratio: number | null;
}

export interface DashboardMetrics {
  week: {
    start: CalendarDate;
    end: CalendarDate;
    minutes: number;
    goal: number;
    /** Nulo sem meta; pode passar de 1. */
    progress: number | null;
    days: { date: CalendarDate; minutes: number }[];
  };
  bySubject: { subjectId: string; minutes: number; share: number }[];
  byType: { type: SessionType; minutes: number }[];
  accuracy: SubjectAccuracy[];
  reviews: { pending: number; overdue: number; today: number };
  streak: number;
}

export const formatAccuracy = ({ ratio, answered, correct }: SubjectAccuracy) =>
  ratio === null ? describeAccuracy(0, 0) : describeAccuracy(answered, correct);

const totalMinutes = (sessions: SessionInput[]) => summarizeSessions(sessions).minutes;

function countStreak(dates: Set<CalendarDate>, today: CalendarDate): number {
  // O dia de hoje ainda pode ser estudado.
  let day = dates.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (dates.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  return streak;
}

export function computeDashboard(input: DashboardInput): DashboardMetrics {
  const today = todayInTimezone(input.timezone, input.now);
  // Uma troca de fuso pode deixar uma Sessão adiante de hoje.
  const sessions = input.sessions.filter((s) => s.date <= today);

  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(today, -weekday);
  const thisWeek = sessions.filter((s) => s.date >= start);
  const minutes = totalMinutes(thisWeek);
  const goal = weeklyMinutes(input.availability ?? []);

  const ofSubject = (list: SessionInput[], id: string) => list.filter((s) => s.subjectId === id);
  const inPeriod = input.period === 'week' ? thisWeek : sessions;
  const periodTotal = totalMinutes(inPeriod);

  const accuracy = input.subjectIds
    .map((subjectId): SubjectAccuracy => {
      const { answered, correct } = summarizeSessions(ofSubject(sessions, subjectId));
      return {
        subjectId,
        answered,
        correct,
        ratio: answered >= MIN_QUESTIONS ? correct / answered : null,
      };
    })
    .sort((a, b) => {
      if (a.ratio === null || b.ratio === null) return Number(a.ratio === null) - Number(b.ratio === null);
      return a.ratio - b.ratio;
    });

  const groups = groupReviews(input.reviews, today);

  return {
    week: {
      start,
      end: addDays(start, 6),
      minutes,
      goal,
      progress: goal > 0 ? minutes / goal : null,
      days: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(start, i);
        return { date, minutes: totalMinutes(thisWeek.filter((s) => s.date === date)) };
      }),
    },
    bySubject: input.subjectIds
      .map((subjectId) => {
        const studied = totalMinutes(ofSubject(inPeriod, subjectId));
        return { subjectId, minutes: studied, share: studied / periodTotal };
      })
      .filter((row) => row.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes),
    byType: (Object.keys(SESSION_TYPE_LABELS) as SessionType[])
      .map((type) => ({ type, minutes: totalMinutes(inPeriod.filter((s) => s.type === type)) }))
      .filter((row) => row.minutes > 0),
    accuracy,
    reviews: {
      pending: groups.overdue.length + groups.today.length + groups.upcoming.length,
      overdue: groups.overdue.length,
      today: groups.today.length,
    },
    streak: countStreak(new Set(sessions.map((s) => s.date)), today),
  };
}
