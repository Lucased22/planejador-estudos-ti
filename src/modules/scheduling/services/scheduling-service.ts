import {
  DuplicateSubjectError,
  RecordUnavailableError,
  StaleRecordError,
  validSubject,
  type SubjectService,
} from '@/modules/subjects/services/subject-service';
import type { SubjectChanges, VersionedRef } from '@/modules/subjects/types';
import type {
  AvailabilityInput,
  BlockRef,
  Schedule,
  SchedulingRepository,
  SubjectChangePreview,
} from '../types';
import { affectsCycle, recalculateRound } from './recalculation';
import { isRoundFinished } from './block-rules';
import { generateRound, sameAvailability, toCycleSubjects, validateAvailability } from './cycle-rules';

export class ScheduleValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScheduleValidationError';
  }
}

export class ScheduleConflictError extends Error {
  constructor() {
    super('A Disponibilidade ou o Ciclo mudou em outro dispositivo. Os dados foram recarregados.');
    this.name = 'ScheduleConflictError';
  }
}

export class ScheduleUnavailableError extends Error {
  constructor() {
    super('Este Plano não está mais disponível.');
    this.name = 'ScheduleUnavailableError';
  }
}

export interface SchedulingService {
  load(planId: string): Promise<Schedule>;
  /** Como `load`, mas gera a próxima Volta quando a atual terminou. */
  loadCurrent(planId: string): Promise<Schedule>;
  reorderBlocks(planId: string, roundNumber: number, order: BlockRef[]): Promise<void>;
  saveAvailability(
    planId: string,
    input: AvailabilityInput,
    expectedVersion: number | null,
  ): Promise<void>;
  /** Salva a Disponibilidade e gera a primeira Volta do Plano. */
  generateCycle(
    planId: string,
    input: AvailabilityInput,
    expectedVersion: number | null,
  ): Promise<void>;
  /** Nulo quando a mudança não afeta Blocos pendentes e pode ser salva direto. */
  previewSubjectChange(
    planId: string,
    subject: VersionedRef,
    changes: SubjectChanges,
  ): Promise<SubjectChangePreview | null>;
  /** Salva a Disciplina e substitui os Blocos pendentes de uma só vez. */
  confirmSubjectChange(preview: SubjectChangePreview): Promise<void>;
}

const toRef = ({ id, version }: VersionedRef): VersionedRef => ({ id, version });

function validated(input: AvailabilityInput): AvailabilityInput {
  const result = validateAvailability(input);
  if (!result.valid) {
    const { days, blockMinutes, reviewMinutes } = result.errors;
    throw new ScheduleValidationError(
      [...Object.values(days ?? {}), blockMinutes, reviewMinutes].filter(Boolean).join(' '),
    );
  }
  return result.value;
}

export function createSchedulingService(
  repository: SchedulingRepository,
  subjects: Pick<SubjectService, 'listByPlan'>,
): SchedulingService {
  return {
    load: (planId) => repository.load(planId),
    loadCurrent: async (planId) => {
      for (let attempt = 1; ; attempt++) {
        const schedule = await repository.load(planId);
        const { availability, round } = schedule;
        if (!availability || !round || !isRoundFinished(round)) return schedule;
        const active = toCycleSubjects(await subjects.listByPlan(planId));
        const result = generateRound(active, availability.minutes, availability.blockMinutes);
        if (!result.ok) return schedule;
        try {
          await repository.createRound(
            planId,
            round.number + 1,
            availability.version,
            result.blocks,
          );
          return await repository.load(planId);
        } catch (err) {
          if (!(err instanceof ScheduleConflictError)) throw err;
          if (attempt >= 3) throw new Error('Não foi possível gerar a próxima Volta.');
        }
      }
    },
    reorderBlocks: (planId, roundNumber, order) =>
      repository.reorderBlocks(planId, roundNumber, order),
    saveAvailability: async (planId, input, expectedVersion) =>
      repository.saveAvailability(planId, validated(input), expectedVersion),
    generateCycle: async (planId, input, expectedVersion) => {
      const value = validated(input);
      const active = toCycleSubjects(await subjects.listByPlan(planId));
      const result = generateRound(active, value.minutes, value.blockMinutes);
      if (!result.ok) throw new ScheduleValidationError(result.error);

      await repository.saveAvailability(planId, value, expectedVersion);
      const { availability } = await repository.load(planId);
      if (!availability || !sameAvailability(availability, value)) {
        throw new ScheduleConflictError();
      }
      await repository.createRound(planId, 1, availability.version, result.blocks);
    },
    previewSubjectChange: async (planId, subject, changes) => {
      const [list, { availability, round }] = await Promise.all([
        subjects.listByPlan(planId),
        repository.load(planId),
      ]);
      const current = list.find((item) => item.id === subject.id);
      if (!current) throw new RecordUnavailableError();

      const next = {
        ...validSubject({ ...current, ...changes }),
        id: current.id,
        isActive: changes.isActive ?? current.isActive,
      };
      if (current.version !== subject.version) {
        // Repetição de uma gravação cuja resposta se perdeu: o salvamento direto a aceita.
        if (Object.entries(next).every(([key, value]) => current[key as keyof typeof next] === value)) {
          return null;
        }
        throw new StaleRecordError();
      }
      if (list.some((s) => s.id !== next.id && s.name.toLowerCase() === next.name.toLowerCase())) {
        throw new DuplicateSubjectError();
      }
      if (!round || isRoundFinished(round) || !affectsCycle(current, next)) return null;
      const active = toCycleSubjects(list.map((item) => (item.id === next.id ? next : item)));
      if (active.length === 0) return null;

      const pending = round.blocks.filter((block) => block.status === 'pending').map(toRef);
      const inUse = await repository.blocksInUse(
        planId,
        pending.map((block) => block.id),
      );
      const { kept, added, result, comparison } = recalculateRound(round.blocks, active, inUse);
      if (added.length === 0) return null;
      return {
        planId,
        roundNumber: round.number,
        subject: next,
        subjects: list.map(toRef),
        pending,
        added,
        keptCount: kept.length,
        schedule: {
          availability,
          round: {
            number: round.number,
            blocks: result.map(({ subjectId, minutes }, index) => ({
              id: String(index),
              version: 1,
              status: 'pending',
              subjectId,
              minutes,
            })),
          },
        },
        comparison,
      };
    },
    confirmSubjectChange: (preview) => repository.recalculate(preview),
  };
}
