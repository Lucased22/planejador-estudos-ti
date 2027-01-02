import type { SubjectService } from '@/modules/subjects/services/subject-service';
import type { AvailabilityInput, BlockRef, Schedule, SchedulingRepository } from '../types';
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
}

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
  };
}
