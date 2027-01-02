import type { AvailabilityInput, PlannedBlock } from '../types';

export const WEEKDAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
export const DAY_LIMITS = { min: 0, max: 1440 };
export const BLOCK_LIMITS = { min: 15, max: 240 };
export const REVIEW_LIMITS = { min: 10, max: 120 };

export interface AvailabilityErrors {
  days?: Record<number, string>;
  blockMinutes?: string;
  reviewMinutes?: string;
}

export type AvailabilityValidation =
  | { valid: true; value: AvailabilityInput }
  | { valid: false; errors: AvailabilityErrors };

export interface CycleSubject {
  id: string;
  priority: number;
  order: number;
}

export type RoundResult = { ok: true; blocks: PlannedBlock[] } | { ok: false; error: string };

export const NO_AVAILABILITY = 'Informe tempo disponível em pelo menos um dia da semana.';

export const NO_SUBJECTS = 'Cadastre ou ative pelo menos uma Disciplina para gerar o Ciclo.';

export function sameAvailability(a: AvailabilityInput, b: AvailabilityInput): boolean {
  return (
    a.blockMinutes === b.blockMinutes &&
    a.reviewMinutes === b.reviewMinutes &&
    a.minutes.length === b.minutes.length &&
    a.minutes.every((value, day) => value === b.minutes[day])
  );
}

export function defaultAvailability(): AvailabilityInput {
  return { minutes: WEEKDAYS.map(() => 0), blockMinutes: 50, reviewMinutes: 30 };
}

const within = (value: number, { min, max }: { min: number; max: number }) =>
  Number.isInteger(value) && value >= min && value <= max;

export function validateAvailability(input: AvailabilityInput): AvailabilityValidation {
  const errors: AvailabilityErrors = {};
  WEEKDAYS.forEach((_, day) => {
    if (!within(input.minutes[day], DAY_LIMITS)) {
      errors.days = { ...errors.days, [day]: 'Use um número inteiro de 0 a 1440.' };
    }
  });
  if (!within(input.blockMinutes, BLOCK_LIMITS)) {
    errors.blockMinutes = 'A duração do Bloco deve ser um número inteiro de 15 a 240 minutos.';
  }
  if (!within(input.reviewMinutes, REVIEW_LIMITS)) {
    errors.reviewMinutes = 'A duração da Revisão deve ser um número inteiro de 10 a 120 minutos.';
  }
  return Object.keys(errors).length > 0
    ? { valid: false, errors }
    : { valid: true, value: { ...input, minutes: input.minutes.slice(0, WEEKDAYS.length) } };
}

export const priorityOf = ({ weight, difficulty }: { weight: number; difficulty: number }) =>
  weight * difficulty;

/** Recebe as Disciplinas na ordem de cadastro. */
export function toCycleSubjects(
  subjects: { id: string; weight: number; difficulty: number; isActive: boolean }[],
): CycleSubject[] {
  return subjects.flatMap((subject, order) =>
    subject.isActive ? [{ id: subject.id, priority: priorityOf(subject), order }] : [],
  );
}

export const weeklyMinutes = (minutes: number[]) => minutes.reduce((sum, day) => sum + day, 0);

export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

const sumPriority = (list: CycleSubject[]) => list.reduce((sum, item) => sum + item.priority, 0);

export function distribute(subjects: CycleSubject[], size: number): Map<CycleSubject, number> {
  const counts = new Map<CycleSubject, number>();
  let open = subjects;
  let remaining = size;
  // Quem ficaria com cota menor que um recebe o Bloco garantido, e o resto é redistribuído.
  for (;;) {
    const total = sumPriority(open);
    const small = open.filter((item) => item.priority * remaining < total);
    if (small.length === 0) break;
    small.forEach((item) => counts.set(item, 1));
    remaining -= small.length;
    open = open.filter((item) => !counts.has(item));
  }

  const total = sumPriority(open);
  const shares = open.map((item) => ({
    item,
    whole: Math.floor((item.priority * remaining) / total),
    rest: (item.priority * remaining) % total,
  }));
  shares.forEach(({ item, whole }) => counts.set(item, whole));
  const leftovers = remaining - shares.reduce((sum, share) => sum + share.whole, 0);
  [...shares]
    .sort((a, b) => b.rest - a.rest || a.item.order - b.item.order)
    .slice(0, leftovers)
    .forEach(({ item, whole }) => counts.set(item, whole + 1));
  return counts;
}

export function interleave(subjects: CycleSubject[], counts: Map<CycleSubject, number>, size: number) {
  const state = subjects.map((item) => ({
    item,
    count: counts.get(item)!,
    left: counts.get(item)!,
    credit: 0,
  }));
  type Entry = (typeof state)[number];
  const sequence: CycleSubject[] = [];
  let previous: Entry | undefined;
  const dominant = state.find((entry) => entry.count > Math.ceil(size / 2));
  const byCredit = (pool: Entry[]) =>
    pool.reduce((best, entry) => (entry.credit > best.credit ? entry : best));

  for (let remaining = size; remaining > 0; remaining--) {
    const candidates = state.filter((entry) => entry.left > 0);
    state.forEach((entry) => (entry.credit += entry.count));
    const others = candidates.filter((entry) => entry !== previous);
    let chosen: Entry;
    if (dominant) {
      // Cada Bloco das outras Disciplinas separa dois Blocos da dominante.
      chosen = previous === dominant ? byCredit(candidates) : dominant;
    } else {
      // Uma Disciplina com mais da metade do que resta precisa entrar agora.
      chosen = others.find((entry) => entry.left * 2 > remaining) ?? byCredit(others);
    }
    chosen.credit -= size;
    chosen.left--;
    sequence.push(chosen.item);
    previous = chosen;
  }
  return sequence;
}

export function generateRound(
  subjects: CycleSubject[],
  minutes: number[],
  blockMinutes: number,
): RoundResult {
  const total = weeklyMinutes(minutes);
  if (total <= 0) return { ok: false, error: NO_AVAILABILITY };
  if (subjects.length === 0) {
    return { ok: false, error: NO_SUBJECTS };
  }
  const ordered = [...subjects].sort((a, b) => a.order - b.order);
  const size = Math.max(Math.floor(total / blockMinutes), ordered.length);
  const sequence = interleave(ordered, distribute(ordered, size), size);
  return { ok: true, blocks: sequence.map(({ id }) => ({ subjectId: id, minutes: blockMinutes })) };
}
