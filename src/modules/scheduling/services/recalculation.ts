import type { CycleBlock, DistributionChange, PlannedBlock } from '../types';
import { distribute, interleave, priorityOf, type CycleSubject } from './cycle-rules';

interface SubjectFactors {
  weight: number;
  difficulty: number;
  isActive: boolean;
}

export interface Recalculation {
  /** Blocos pendentes em uso, que continuam na Volta. */
  kept: CycleBlock[];
  replaced: CycleBlock[];
  added: PlannedBlock[];
  /** Blocos pendentes na ordem em que ficarão. */
  result: PlannedBlock[];
  /** Blocos pendentes por Disciplina. */
  comparison: DistributionChange[];
}

export function affectsCycle(current: SubjectFactors, change: Partial<SubjectFactors>): boolean {
  const next = { ...current, ...change };
  if (next.isActive !== current.isActive) return true;
  return current.isActive && priorityOf(next) !== priorityOf(current);
}

const countOf = (blocks: PlannedBlock[], subjectId: string) =>
  blocks.filter((block) => block.subjectId === subjectId).length;

export function recalculateRound(
  blocks: CycleBlock[],
  subjects: CycleSubject[],
  inUse: string[],
): Recalculation {
  const ordered = [...subjects].sort((a, b) => a.order - b.order);
  const pending = blocks.filter((block) => block.status === 'pending');
  const kept = pending.filter((block) => inUse.includes(block.id));
  const replaced = pending.filter((block) => !inUse.includes(block.id));
  const fixed = blocks.filter((block) => !replaced.includes(block));
  const size = replaced.length;

  const target = distribute(ordered, Math.max(blocks.length, ordered.length));
  const needs = ordered.map((item) => ({
    item,
    need: target.get(item)! - countOf(fixed, item.id),
    fixed: countOf(fixed, item.id),
  }));
  const counts = new Map(needs.map(({ item, need }) => [item, Math.max(need, 0)]));
  let total = [...counts.values()].reduce((sum, count) => sum + count, 0);

  const adjust = (step: 1 | -1) => {
    const pool = step === 1 ? needs : needs.filter(({ item }) => counts.get(item)! > 0);
    const totalOf = (entry: (typeof needs)[number]) => entry.fixed + counts.get(entry.item)!;
    // No corte, preserva o único Bloco de cada Disciplina e, no empate, a cadastrada antes.
    const score = (entry: (typeof needs)[number]) =>
      step === 1 ? entry.need : (totalOf(entry) > 1 ? 1e6 : 0) - entry.need;
    const chosen = pool.reduce((best, entry) =>
      score(entry) > score(best) || (step === -1 && score(entry) === score(best)) ? entry : best,
    );
    chosen.need -= step;
    counts.set(chosen.item, counts.get(chosen.item)! + step);
    total += step;
  };
  if (ordered.length > 0) {
    while (total < size) adjust(1);
    while (total > size) adjust(-1);
  }

  // Blocos estudados em parte ficam mais curtos; o maior preserva a duração da Volta.
  const minutes = Math.max(...blocks.map((block) => block.minutes));
  const added = interleave(ordered, counts, total).map(({ id }) => ({ subjectId: id, minutes }));

  const after = [...kept, ...added];
  let next = 0;
  const result = pending.map((block) => (inUse.includes(block.id) ? block : added[next++]));
  const ids = new Set([...ordered.map((item) => item.id), ...pending.map((b) => b.subjectId)]);
  const comparison = [...ids]
    .map((subjectId) => ({
      subjectId,
      before: countOf(pending, subjectId),
      after: countOf(after, subjectId),
    }))
    .filter((row) => row.before > 0 || row.after > 0);

  return { kept, replaced, added, result, comparison };
}
