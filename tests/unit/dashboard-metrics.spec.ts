import { describe, expect, it } from 'vitest';
import {
  computeDashboard,
  formatAccuracy,
  type DashboardInput,
} from '@/modules/dashboard/services/dashboard-metrics';
import type { SessionInput } from '@/modules/study-sessions/types';

const session = (changes: Partial<SessionInput> = {}): SessionInput => ({
  subjectId: 'a',
  topicId: null,
  type: 'theory',
  date: '2027-01-06',
  minutes: 30,
  answered: null,
  correct: null,
  ...changes,
});
const on = (date: string, minutes = 30) => session({ date, minutes });
const quiz = (subjectId: string, answered: number, correct: number) =>
  session({ subjectId, type: 'questions', answered, correct });

// Quarta-feira, 06/01/2027.
const compute = (changes: Partial<DashboardInput> = {}) =>
  computeDashboard({
    sessions: [],
    reviews: [],
    availability: [60, 60, 60, 0, 0, 0, 0],
    subjectIds: ['a', 'b', 'c'],
    now: new Date('2027-01-06T15:00:00Z'),
    timezone: 'America/Manaus',
    period: 'week',
    ...changes,
  });

describe('indicadores do Painel (RF11, RN06, RN08, RN26)', () => {
  it('soma a semana de segunda a domingo e usa a Disponibilidade como meta', () => {
    const { week } = compute({
      sessions: [on('2027-01-03', 100), on('2027-01-04', 40), on('2027-01-06', 50)],
    });
    expect(week).toMatchObject({ start: '2027-01-04', end: '2027-01-10', minutes: 90, goal: 180 });
    expect(week.progress).toBe(0.5);
    expect(week.days.map((d) => d.minutes)).toEqual([40, 0, 50, 0, 0, 0, 0]);
  });

  it('vira a semana conforme o fuso do usuário', () => {
    const now = new Date('2027-01-11T02:00:00Z');
    const sessions = [on('2027-01-10')];
    expect(compute({ now, sessions }).week).toMatchObject({ start: '2027-01-04', minutes: 30 });
    expect(compute({ now, sessions, timezone: 'Asia/Tokyo' }).week).toMatchObject({
      start: '2027-01-11',
      minutes: 0,
    });
  });

  it('não conta tempo planejado como realizado', () => {
    const result = compute({ reviews: [{ dueDate: '2027-01-06', status: 'pending' }] });
    expect(result.week.minutes).toBe(0);
    expect(result.week.progress).toBe(0);
    expect(result.bySubject).toEqual([]);
    expect(result.streak).toBe(0);
  });

  it('fica sem progresso quando não há meta', () => {
    expect(compute({ availability: null }).week).toMatchObject({ goal: 0, progress: null });
  });

  it('distribui o tempo por Disciplina e por tipo no período', () => {
    const sessions = [
      on('2027-01-05', 20),
      session({ subjectId: 'b', type: 'review', minutes: 50 }),
      session({ date: '2026-12-01', minutes: 100 }),
    ];
    const week = compute({ sessions });
    expect(week.bySubject).toEqual([
      { subjectId: 'b', minutes: 50, share: 50 / 70 },
      { subjectId: 'a', minutes: 20, share: 20 / 70 },
    ]);
    expect(week.byType).toEqual([
      { type: 'theory', minutes: 20 },
      { type: 'review', minutes: 50 },
    ]);
    expect(compute({ sessions, period: 'all' }).bySubject[0]).toEqual({
      subjectId: 'a',
      minutes: 120,
      share: 120 / 170,
    });
  });

  it('ordena o aproveitamento do pior para o melhor, com "sem dados" no fim', () => {
    const { accuracy } = compute({
      sessions: [quiz('a', 10, 9), quiz('a', 10, 7), quiz('b', 19, 10), quiz('c', 40, 0)],
    });
    expect(accuracy.map((row) => [row.subjectId, formatAccuracy(row)])).toEqual([
      ['c', '0%'],
      ['a', '80%'],
      ['b', 'sem dados'],
    ]);
    expect(accuracy[1]).toMatchObject({ answered: 20, correct: 16 });
    expect(formatAccuracy(compute().accuracy[0])).toBe('sem dados');
  });

  it('desempata o aproveitamento pela ordem de cadastro', () => {
    const { accuracy } = compute({ sessions: [quiz('c', 20, 10), quiz('b', 40, 20)] });
    expect(accuracy.map((row) => row.subjectId)).toEqual(['b', 'c', 'a']);
  });

  it('ignora Sessões adiante de hoje após troca de fuso', () => {
    const result = compute({ sessions: [on('2027-01-07')], period: 'all' });
    expect(result.week.minutes).toBe(0);
    expect(result.bySubject).toEqual([]);
  });

  it('conta Revisões pendentes e vencidas', () => {
    const { reviews } = compute({
      reviews: [
        { dueDate: '2027-01-05', status: 'pending' },
        { dueDate: '2027-01-06', status: 'pending' },
        { dueDate: '2027-01-09', status: 'pending' },
        { dueDate: '2027-01-01', status: 'completed' },
      ],
    });
    expect(reviews).toEqual({ pending: 3, overdue: 1, today: 1 });
  });

  it('conta dias seguidos na Sequência de estudos', () => {
    const sessions = [on('2027-01-06'), on('2027-01-06'), on('2027-01-05'), on('2027-01-03')];
    expect(compute({ sessions }).streak).toBe(2);
    expect(compute({ sessions: [on('2027-01-05'), on('2027-01-04')] }).streak).toBe(2);
    expect(compute({ sessions: [on('2027-01-04')] }).streak).toBe(0);
  });

  it('atravessa a virada do ano e respeita o fuso na Sequência', () => {
    const sessions = [on('2026-12-31'), on('2027-01-01')];
    const now = new Date('2027-01-03T02:00:00Z');
    expect(compute({ sessions, now }).streak).toBe(2);
    expect(compute({ sessions, now, timezone: 'UTC' }).streak).toBe(0);
  });
});
