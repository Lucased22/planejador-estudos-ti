import { describe, expect, it } from 'vitest';
import {
  describeAccuracy,
  remainingMinutes,
  summarizeSessions,
  validateSession,
} from '@/modules/study-sessions/services/session-rules';
import type { SessionInput } from '@/modules/study-sessions/types';

const TODAY = '2027-01-10';
const valid: SessionInput = {
  subjectId: 's1',
  topicId: 't1',
  type: 'theory',
  date: TODAY,
  minutes: 40,
  answered: null,
  correct: null,
};
const errorsOf = (changes: Partial<SessionInput>) => {
  const result = validateSession({ ...valid, ...changes }, TODAY);
  return result.valid ? [] : Object.keys(result.errors);
};

describe('Sessão de estudo (RF07, RF08, RN06, RN08, RN22)', () => {
  it('aceita Sessão válida, sem Tópico e com questões', () => {
    expect(validateSession(valid, TODAY)).toEqual({ valid: true, value: valid });
    expect(errorsOf({ topicId: null, date: '2026-12-01', answered: 10, correct: 0 })).toEqual([]);
    expect(errorsOf({ answered: 10, correct: 10, minutes: 1440 })).toEqual([]);
  });

  it('recusa campos ausentes ou inválidos', () => {
    expect(errorsOf({ subjectId: '' })).toEqual(['subjectId']);
    expect(errorsOf({ date: '' })).toEqual(['date']);
    expect(errorsOf({ date: '2027-02-30' })).toEqual(['date']);
    expect(errorsOf({ date: '2027-01-11' })).toEqual(['date']);
    for (const minutes of [0, 1441, 2.5, Number.NaN]) {
      expect(errorsOf({ minutes })).toEqual(['minutes']);
    }
  });

  it('recusa corretas fora do intervalo e contagens incompletas', () => {
    expect(validateSession({ ...valid, answered: 10, correct: 11 }, TODAY)).toEqual({
      valid: false,
      errors: { correct: 'As corretas devem ser um número inteiro de 0 a 10.' },
    });
    expect(errorsOf({ answered: 10, correct: -1 })).toEqual(['correct']);
    expect(errorsOf({ answered: 10 })).toEqual(['correct']);
    expect(errorsOf({ correct: 3 })).toEqual(['answered']);
    expect(errorsOf({ answered: 0, correct: 0 })).toEqual(['answered']);
  });

  it('calcula o restante de uma Sessão parcial', () => {
    expect(remainingMinutes(40, 25)).toBe(15);
    expect(remainingMinutes(40, 40)).toBe(0);
    expect(remainingMinutes(40, 55)).toBe(0);
    expect(remainingMinutes(40, Number.NaN)).toBe(0);
  });

  it('soma o tempo real e o aproveitamento', () => {
    expect(
      summarizeSessions([
        { minutes: 25, answered: 10, correct: 9 },
        { minutes: 50, answered: 30, correct: 15 },
        { minutes: 20, answered: null, correct: null },
      ]),
    ).toEqual({ minutes: 95, answered: 40, correct: 24 });
  });

  it('mostra "sem dados" quando não há respostas', () => {
    expect(describeAccuracy(0, 0)).toBe('sem dados');
    expect(describeAccuracy(10, 0)).toBe('0%');
    expect(describeAccuracy(40, 24)).toBe('60%');
  });
});
