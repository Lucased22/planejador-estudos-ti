import type { Subject, Topic } from '@/modules/subjects/types';
import type { CycleBlock, CycleRound } from '../types';

export type SuggestedType = 'theory' | 'questions';

export const SUGGESTED_TYPE_LABELS: Record<SuggestedType, string> = {
  theory: 'Teoria',
  questions: 'Questões externas',
};

export const ROUND_BLOCKED =
  'Para gerar a próxima Volta, informe Disponibilidade em algum dia e mantenha ao menos uma Disciplina ativa.';

export interface NextBlock {
  block: CycleBlock;
  subjectName: string;
  topic: Topic | null;
  type: SuggestedType;
}

export const pendingBlocks = (blocks: CycleBlock[]) =>
  blocks.filter((block) => block.status === 'pending');

export const isRoundFinished = (round: CycleRound) => pendingBlocks(round.blocks).length === 0;

export function nextBlock(blocks: CycleBlock[], subjects: Subject[]): NextBlock | null {
  const block = pendingBlocks(blocks)[0];
  if (!block) return null;
  const subject = subjects.find((item) => item.id === block.subjectId);
  const topics = subject?.topics ?? [];
  const topic = topics.find((item) => item.status === 'pending') ?? null;
  return {
    block,
    subjectName: subject?.name ?? 'Disciplina',
    topic,
    type: !topic && topics.some((item) => item.status === 'completed') ? 'questions' : 'theory',
  };
}

export function skipBlock(blocks: CycleBlock[], id: string): CycleBlock[] {
  const pending = pendingBlocks(blocks);
  const skipped = pending.find((block) => block.id === id);
  return skipped ? [...pending.filter((block) => block !== skipped), skipped] : pending;
}

export function moveBlock(blocks: CycleBlock[], id: string, offset: -1 | 1): CycleBlock[] {
  const pending = pendingBlocks(blocks);
  const from = pending.findIndex((block) => block.id === id);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= pending.length) return pending;
  [pending[from], pending[to]] = [pending[to], pending[from]];
  return pending;
}
