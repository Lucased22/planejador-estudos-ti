import type { SubjectInput, VersionedRef } from '@/modules/subjects/types';

export interface AvailabilityInput {
  /** Minutos por dia da semana, de segunda (0) a domingo (6). */
  minutes: number[];
  blockMinutes: number;
  reviewMinutes: number;
}

export interface Availability extends AvailabilityInput {
  version: number;
}

export interface PlannedBlock {
  subjectId: string;
  minutes: number;
}

export type BlockStatus = 'pending' | 'completed';

export interface CycleBlock extends PlannedBlock {
  id: string;
  status: BlockStatus;
  version: number;
}

export type BlockRef = Pick<CycleBlock, 'id' | 'version'>;

export interface CycleRound {
  number: number;
  blocks: CycleBlock[];
}

export interface Schedule {
  availability: Availability | null;
  round: CycleRound | null;
}

export interface DistributionChange {
  subjectId: string;
  before: number;
  after: number;
}

export interface SubjectChangePreview {
  planId: string;
  roundNumber: number;
  subject: SubjectInput & { id: string; isActive: boolean };
  /** Versões lidas de todas as Disciplinas e de todos os Blocos pendentes. */
  subjects: VersionedRef[];
  pending: BlockRef[];
  added: PlannedBlock[];
  keptCount: number;
  /** Ciclo como ficará após a confirmação. */
  schedule: Schedule;
  comparison: DistributionChange[];
}

export interface SchedulingRepository {
  load(planId: string): Promise<Schedule>;
  /** Dentre `blockIds`, os ligados a uma Sessão ou ao Cronômetro. */
  blocksInUse(planId: string, blockIds: string[]): Promise<string[]>;
  recalculate(preview: SubjectChangePreview): Promise<void>;
  /** `expectedVersion` nulo cria a primeira Disponibilidade do Plano. */
  saveAvailability(
    planId: string,
    input: AvailabilityInput,
    expectedVersion: number | null,
  ): Promise<void>;
  createRound(
    planId: string,
    roundNumber: number,
    availabilityVersion: number,
    blocks: PlannedBlock[],
  ): Promise<void>;
  /** `order` traz todos os Blocos pendentes da Volta, com as versões lidas. */
  reorderBlocks(planId: string, roundNumber: number, order: BlockRef[]): Promise<void>;
}
