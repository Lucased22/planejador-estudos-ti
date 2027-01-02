import { describe, expect, it } from 'vitest';
import {
  defaultAvailability,
  generateRound,
  priorityOf,
  validateAvailability,
  type CycleSubject,
} from '@/modules/scheduling/services/cycle-rules';

const subjects = (...priorities: number[]): CycleSubject[] =>
  priorities.map((priority, index) => ({ id: 'ABCDEFGH'[index], priority, order: index }));

const week = (minutes: number) => [minutes, 0, 0, 0, 0, 0, 0];

function round(list: CycleSubject[], blocks: number): string {
  const availability = [0, 0, 0, 0, 0, 0, 0];
  let left = blocks * 60;
  for (let day = 0; left > 0; day++) {
    availability[day] = Math.min(left, 1440);
    left -= availability[day];
  }
  const result = generateRound(list, availability, 60);
  if (!result.ok) throw new Error(result.error);
  return result.blocks.map((block) => block.subjectId).join('');
}

const counts = (sequence: string) =>
  Object.fromEntries([...'ABCDEFGH'].filter((id) => sequence.includes(id)).map((id) => [id, sequence.split(id).length - 1]));

describe('geração da Volta (RF05, RN02, RN03, RN04)', () => {
  it('calcula a Prioridade como peso × dificuldade', () => {
    expect(priorityOf({ weight: 4, difficulty: 3 })).toBe(12);
  });

  it('recusa gerar sem nenhum dia com tempo positivo', () => {
    expect(generateRound(subjects(3), week(0), 50)).toEqual({
      ok: false,
      error: 'Informe tempo disponível em pelo menos um dia da semana.',
    });
  });

  it('recusa gerar sem Disciplina ativa', () => {
    expect(generateRound([], week(100), 50)).toEqual({
      ok: false,
      error: 'Cadastre ou ative pelo menos uma Disciplina para gerar o Ciclo.',
    });
  });

  it('usa os Blocos inteiros que cabem na semana', () => {
    const result = generateRound(subjects(3), [60, 60, 0, 0, 0, 0, 0], 50);
    expect(result).toEqual({
      ok: true,
      blocks: [
        { subjectId: 'A', minutes: 50 },
        { subjectId: 'A', minutes: 50 },
      ],
    });
  });

  it('distribui proporcionalmente à Prioridade', () => {
    expect(counts(round(subjects(5, 3, 2), 10))).toEqual({ A: 5, B: 3, C: 2 });
  });

  it('entrega as sobras aos maiores restos', () => {
    // Cotas 3,11 / 2,33 / 1,56
    expect(counts(round(subjects(4, 3, 2), 7))).toEqual({ A: 3, B: 2, C: 2 });
  });

  it('desempata restos iguais pela ordem de cadastro', () => {
    expect(counts(round(subjects(2, 2, 2).reverse(), 5))).toEqual({ A: 2, B: 2, C: 1 });
  });

  it('garante um Bloco por Disciplina ativa', () => {
    expect(counts(round(subjects(15, 1, 1), 6))).toEqual({ A: 4, B: 1, C: 1 });
    expect(round(subjects(3, 2, 1), 1)).toBe('ABC');
  });

  it('gera ao menos um Bloco quando a semana é menor que um Bloco', () => {
    expect(generateRound(subjects(3), week(10), 50)).toEqual({
      ok: true,
      blocks: [{ subjectId: 'A', minutes: 50 }],
    });
  });

  it('intercala em rodízio ponderado suave', () => {
    expect(round(subjects(5, 1, 1), 7)).toBe('AABACAA');
    expect(round(subjects(1, 1, 1), 6)).toBe('ABCABC');
  });

  it('evita repetições consecutivas sempre que possível', () => {
    const cases = [[3, 2], [4, 3, 1], [5, 3, 2], [6, 4, 2, 1], [9, 6, 4, 3], [15, 10, 8, 5, 3]];
    for (const priorities of cases) {
      for (let size = priorities.length; size <= 40; size++) {
        const sequence = round(subjects(...priorities), size);
        expect(sequence).toHaveLength(size);
        const largest = Math.max(...Object.values(counts(sequence)));
        if (largest <= Math.ceil(size / 2)) {
          expect(sequence, `${priorities} em ${size}`).not.toMatch(/(.)\1/);
        }
      }
    }
  });

  it('mantém só as repetições inevitáveis quando uma Disciplina domina', () => {
    for (const priorities of [[6, 1, 3], [1, 3, 6], [5, 1, 1], [2, 1], [9, 2, 2, 1]]) {
      const size = priorities.reduce((a, b) => a + b, 0);
      const sequence = round(subjects(...priorities), size);
      const repeats = [...sequence].filter((id, i) => i > 0 && id === sequence[i - 1]).length;
      const largest = Math.max(...priorities);
      expect(repeats, sequence).toBe(Math.max(0, 2 * largest - size - 1));
    }
  });

  it('gera repetições seguidas com uma única Disciplina', () => {
    expect(round(subjects(6), 4)).toBe('AAAA');
  });

  it('gera sempre a mesma Volta para a mesma entrada', () => {
    const list = subjects(12, 6, 5, 3, 3);
    expect(round(list, 17)).toBe(round([...list].reverse(), 17));
  });

  it('mantém a ordem independente dos dias escolhidos', () => {
    const list = subjects(6, 4, 2);
    expect(generateRound(list, [300, 0, 0, 0, 0, 0, 0], 60)).toEqual(
      generateRound(list, [0, 0, 100, 0, 0, 100, 100], 60),
    );
  });
});

describe('Disponibilidade e durações (RF04, RN02)', () => {
  const valid = { minutes: week(120), blockMinutes: 50, reviewMinutes: 30 };

  it('sugere Bloco de 50 e Revisão de 30 minutos', () => {
    expect(defaultAvailability()).toEqual({ minutes: week(0), blockMinutes: 50, reviewMinutes: 30 });
  });

  it('aceita os limites e uma semana toda zerada', () => {
    for (const input of [
      { minutes: [0, 1440, 0, 0, 0, 0, 0], blockMinutes: 15, reviewMinutes: 10 },
      { minutes: week(0), blockMinutes: 240, reviewMinutes: 120 },
    ]) {
      expect(validateAvailability(input)).toEqual({ valid: true, value: input });
    }
  });

  it.each([14, 241, 50.5, Number.NaN])('recusa Bloco de %s minutos', (blockMinutes) => {
    expect(validateAvailability({ ...valid, blockMinutes })).toEqual({
      valid: false,
      errors: { blockMinutes: 'A duração do Bloco deve ser um número inteiro de 15 a 240 minutos.' },
    });
  });

  it.each([9, 121, 30.5])('recusa Revisão de %s minutos', (reviewMinutes) => {
    expect(validateAvailability({ ...valid, reviewMinutes })).toEqual({
      valid: false,
      errors: { reviewMinutes: 'A duração da Revisão deve ser um número inteiro de 10 a 120 minutos.' },
    });
  });

  it.each([-1, 1441, 10.5, Number.NaN])('recusa %s minutos em um dia', (minutes) => {
    expect(validateAvailability({ ...valid, minutes: [0, minutes, 0, 0, 0, 0, 0] })).toEqual({
      valid: false,
      errors: { days: { 1: 'Use um número inteiro de 0 a 1440.' } },
    });
  });
});
