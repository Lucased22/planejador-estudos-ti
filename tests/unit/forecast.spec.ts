import { describe, expect, it } from 'vitest';
import {
  buildForecast,
  forecastForPlan,
  type ForecastInput,
} from '@/modules/scheduling/services/forecast';
import type { Subject } from '@/modules/subjects/types';

// 2027-01-04 é segunda-feira.
const MONDAY = new Date('2027-01-04T15:00:00Z');
const block = (subjectId: string, minutes = 50) => ({ subjectId, minutes });

const forecast = (changes: Partial<ForecastInput> = {}) =>
  buildForecast({
    blocks: [block('A'), block('B'), block('C')],
    nextRound: [block('A'), block('B')],
    reviews: [],
    minutes: [100, 100, 100, 100, 100, 0, 0],
    blockMinutes: 50,
    reviewMinutes: 30,
    now: MONDAY,
    timezone: 'America/Sao_Paulo',
    examDate: null,
    pendingTopics: [],
    days: 7,
    ...changes,
  });

const summary = (result: ReturnType<typeof forecast>) =>
  result.days.map(
    (day) =>
      `${day.date.slice(8)}:${day.items
        .map((item) =>
          item.kind === 'review'
            ? `R${item.review.id}`
            : `${item.kind === 'questions' ? '?' : ''}${item.subjectId}${item.minutes}`,
        )
        .join(' ')}`,
  );

describe('Previsão diária (RF05, RN04, RN05, RN11, RN21)', () => {
  it('distribui Blocos inteiros e continua nas próximas Voltas', () => {
    expect(summary(forecast({ days: 3 }))).toEqual(['04:A50 B50', '05:C50 A50', '06:B50 A50']);
  });

  it('omite dias sem Disponibilidade', () => {
    expect(forecast().days.map((day) => day.date)).toEqual([
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
    ]);
  });

  it('não divide Blocos e usa a sobra para questões da Disciplina do próximo Bloco', () => {
    const result = forecast({ minutes: [80, 60, 59, 0, 0, 0, 0], days: 3 });
    expect(summary(result)).toEqual(['04:A50 ?B30', '05:B50 ?C10', '06:C50']);
  });

  it('avisa sobre dias menores que o Bloco', () => {
    const result = forecast({ minutes: [30, 100, 0, 0, 0, 0, 0], days: 2 });
    expect(result.shortDays).toEqual([{ weekday: 0, minutes: 30 }]);
    expect(summary(result)).toEqual(['04:?A30', '05:A50 B50']);
    expect(result.blockedMinutes).toBeNull();
  });

  it('considera a duração dos Blocos já gerados no aviso de dia curto', () => {
    const result = forecast({ minutes: [45, 100, 0, 0, 0, 0, 0], blockMinutes: 30, nextRound: [block('A', 30)] });
    expect(result.referenceMinutes).toBe(50);
    expect(result.shortDays).toEqual([{ weekday: 0, minutes: 45 }]);
  });

  it('monta a Previsão do Plano só com Blocos pendentes e Disciplinas ativas', () => {
    const subject = (id: string, isActive: boolean): Subject => ({
      id,
      name: id,
      weight: 3,
      difficulty: 2,
      isActive,
      version: 1,
      topics: [
        { id: `${id}1`, name: 'T1', status: 'pending', version: 1 },
        { id: `${id}2`, name: 'T2', status: 'pending', version: 1 },
        { id: `${id}3`, name: 'T3', status: 'completed', version: 1 },
      ],
    });
    const schedule = {
      availability: { minutes: [50, 50, 50, 50, 50, 50, 50], blockMinutes: 50, reviewMinutes: 30, version: 1 },
      round: {
        number: 1,
        blocks: [
          { id: '1', subjectId: 'B', minutes: 50, status: 'completed' as const, version: 1 },
          { id: '2', subjectId: 'B', minutes: 50, status: 'pending' as const, version: 1 },
        ],
      },
    };
    const subjects = [subject('A', true), subject('B', false)];
    const result = forecastForPlan(schedule, subjects, '2027-01-06', MONDAY, 'UTC')!;
    expect(summary(result)).toEqual(['04:B50', '05:A50']);
    expect(result.shortfall).toEqual([{ subjectId: 'A', missing: 1 }]);
    expect(forecastForPlan(schedule, subjects, null, MONDAY, 'UTC')!.days).toHaveLength(7);
    expect(forecastForPlan({ ...schedule, round: null }, subjects, null, MONDAY, 'UTC')).toBeNull();
    const reviews = [{ id: '9', dueDate: '2027-01-01', label: 'T3' }];
    expect(summary(forecastForPlan(schedule, subjects, null, MONDAY, 'UTC', reviews)!)[0]).toBe(
      '04:R9 ?B20',
    );
  });

  it('avisa quando o Bloco não cabe em nenhum dia', () => {
    expect(forecast({ minutes: [40, 0, 0, 0, 0, 0, 0] }).blockedMinutes).toBe(50);
  });

  it('coloca Revisões vencidas e do dia antes dos Blocos', () => {
    const reviews = [
      { id: '2', dueDate: '2027-01-05', label: 'DNS' },
      { id: '1', dueDate: '2027-01-01', label: 'OSI' },
    ];
    expect(summary(forecast({ reviews, days: 2 }))).toEqual(['04:R1 A50 ?B20', '05:R2 B50 ?C20']);
  });

  it('passa para o dia seguinte a Revisão que não cabe, com ao menos uma por dia', () => {
    const reviews = ['1', '2'].map((id) => ({ id, dueDate: '2027-01-04', label: id }));
    const result = forecast({ reviews, minutes: [20, 100, 0, 0, 0, 0, 0], days: 2 });
    expect(summary(result)).toEqual(['04:R1', '05:R2 A50 ?B20']);
  });

  it('começa no dia de hoje do fuso escolhido', () => {
    const now = new Date('2027-01-05T02:00:00Z');
    expect(forecast({ now }).today).toBe('2027-01-04');
    expect(forecast({ now, timezone: 'Asia/Tokyo' }).today).toBe('2027-01-05');
  });

  it('faltar um dia mantém o próximo Bloco pendente', () => {
    const later = forecast({ now: new Date('2027-01-06T15:00:00Z'), days: 1 });
    expect(summary(later)).toEqual(['06:A50 B50']);
  });

  it('lista as Disciplinas que não cabem até a véspera da prova', () => {
    // Dois dias antes da prova: A B C A.
    const result = forecast({
      examDate: '2027-01-06',
      pendingTopics: [
        { subjectId: 'A', count: 2 },
        { subjectId: 'B', count: 3 },
        { subjectId: 'C', count: 2 },
        { subjectId: 'D', count: 0 },
      ],
    });
    expect(result.shortfall).toEqual([
      { subjectId: 'B', missing: 2 },
      { subjectId: 'C', missing: 1 },
    ]);
    expect(result.days).toHaveLength(2);
  });

  it('não avisa de prazo quando tudo cabe ou a prova já passou', () => {
    const pendingTopics = [{ subjectId: 'A', count: 10 }];
    expect(forecast({ examDate: '2027-03-01', pendingTopics }).shortfall).toEqual([]);
    const past = forecast({ examDate: '2027-01-01', pendingTopics });
    expect(past.shortfall).toEqual([]);
    expect(past.days).toHaveLength(5);
  });

  it('sem Disponibilidade não há dias previstos', () => {
    expect(forecast({ minutes: [0, 0, 0, 0, 0, 0, 0], nextRound: [] }).days).toEqual([]);
  });
});
