import { describe, expect, it } from 'vitest';
import { generateRound, type CycleSubject } from '@/modules/scheduling/services/cycle-rules';
import {
  affectsCycle,
  recalculateRound,
} from '@/modules/scheduling/services/recalculation';
import type { CycleBlock } from '@/modules/scheduling/types';

const subjects = (...priorities: number[]): CycleSubject[] =>
  priorities.flatMap((priority, order) =>
    priority > 0 ? [{ id: 'ABCD'[order], priority, order }] : [],
  );

function round(list: CycleSubject[], size: number, done = 0): CycleBlock[] {
  const result = generateRound(list, [size * 40], 40);
  if (!result.ok) throw new Error(result.error);
  return result.blocks.map((block, i) => ({
    ...block,
    id: String(i),
    version: 1,
    status: i < done ? 'completed' : 'pending',
  }));
}

const count = (blocks: { subjectId: string }[]) =>
  blocks.reduce<Record<string, number>>(
    (acc, b) => ({ ...acc, [b.subjectId]: (acc[b.subjectId] ?? 0) + 1 }),
    {},
  );

describe('recálculo da Volta (RF10, RN07, RN10, RN12, RN25)', () => {
  it('redistribui mantendo o tamanho e a duração da Volta', () => {
    const result = recalculateRound(round(subjects(1, 1), 8), subjects(3, 1), []);
    expect(count(result.added)).toEqual({ A: 6, B: 2 });
    expect(result.added.every((b) => b.minutes === 40)).toBe(true);
  });

  it('desconta os Blocos concluídos', () => {
    const blocks = round(subjects(1, 1), 8).map((b, i) =>
      b.subjectId === 'A' && i < 4 ? { ...b, status: 'completed' as const } : b,
    );
    const result = recalculateRound(blocks, subjects(1, 1), []);
    expect(count(result.added)).toEqual({ A: 2, B: 4 });
  });

  it('tira a Disciplina desativada e inclui a ativada', () => {
    const result = recalculateRound(round(subjects(1, 1), 6), subjects(1, 0, 1), []);
    expect(count(result.added)).toEqual({ A: 3, C: 3 });
  });

  it('preserva Blocos pendentes em uso e os desconta', () => {
    const blocks = round(subjects(1, 1), 6);
    blocks[0] = { ...blocks[0], minutes: 10 };
    const result = recalculateRound(blocks, subjects(1, 1), ['0']);
    expect(result.kept).toEqual([blocks[0]]);
    expect(result.replaced).toHaveLength(5);
    expect(count([...result.kept, ...result.added])).toEqual({ A: 3, B: 3 });
    expect(result.added[0].minutes).toBe(40);
  });

  it('mantém a quantidade pendente mesmo com excesso concluído', () => {
    const blocks = round(subjects(5, 1), 6).map((b) =>
      b.subjectId === 'A' ? { ...b, status: 'completed' as const } : b,
    );
    const result = recalculateRound(blocks, subjects(1, 1, 1), []);
    expect(result.added).toHaveLength(1);
    expect(result.added[0].subjectId).toBe('B');
  });

  it('evita repetir a Disciplina de um Bloco preservado', () => {
    const result = recalculateRound(round(subjects(1, 1), 6), subjects(1, 1), ['0']);
    expect(result.result.map((b) => b.subjectId).join('')).toBe('ABABAB');
  });

  it('é determinístico e compara antes e depois', () => {
    const blocks = round(subjects(1, 1), 8);
    const result = recalculateRound(blocks, subjects(3, 1), []);
    expect(recalculateRound(blocks, subjects(3, 1), [])).toEqual(result);
    expect(result.comparison).toEqual([
      { subjectId: 'A', before: 4, after: 6 },
      { subjectId: 'B', before: 4, after: 2 },
    ]);
  });

  it('só recalcula quando Prioridade ou ativação mudam o Ciclo', () => {
    const s = { weight: 2, difficulty: 3, isActive: true };
    expect(affectsCycle(s, { weight: 4 })).toBe(true);
    expect(affectsCycle(s, { weight: 3, difficulty: 2 })).toBe(false);
    expect(affectsCycle(s, { isActive: false })).toBe(true);
    expect(affectsCycle({ ...s, isActive: false }, { weight: 5 })).toBe(false);
  });
});
