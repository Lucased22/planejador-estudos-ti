import type { CalendarDate } from '@/modules/plans/types';
import type { SchedulingService } from '@/modules/scheduling/services/scheduling-service';
import type { BlockLink, SessionInput, SessionRepository, StudySession } from '../types';
import { validateSession } from './session-rules';

export class SessionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionValidationError';
  }
}

export class BlockChangedError extends Error {
  constructor() {
    super('O Ciclo mudou em outro dispositivo. Confira o Bloco atual antes de registrar.');
    this.name = 'BlockChangedError';
  }
}

export class SessionPlanUnavailableError extends Error {
  constructor() {
    super('Este Plano não está mais disponível.');
    this.name = 'SessionPlanUnavailableError';
  }
}

export interface SessionService {
  listByPlan(planId: string): Promise<StudySession[]>;
  record(
    id: string,
    planId: string,
    input: SessionInput,
    block: BlockLink | null,
    today: CalendarDate,
  ): Promise<void>;
}

export function createSessionService(
  repository: SessionRepository,
  scheduling: Pick<SchedulingService, 'loadCurrent'>,
): SessionService {
  return {
    listByPlan: (planId) => repository.listByPlan(planId),
    record: async (id, planId, input, block, today) => {
      const result = validateSession(input, today);
      if (!result.valid) {
        throw new SessionValidationError(Object.values(result.errors).join(' '));
      }
      await repository.record(id, planId, result.value, block);
      if (block) {
        // A Sessão já foi gravada; se isto falhar, a próxima Volta é gerada ao abrir o Ciclo.
        await scheduling.loadCurrent(planId).catch(() => undefined);
      }
    },
  };
}
