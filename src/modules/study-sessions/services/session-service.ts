import type { CalendarDate } from '@/modules/plans/types';
import type { SchedulingService } from '@/modules/scheduling/services/scheduling-service';
import type {
  BlockLink,
  SessionChanges,
  SessionInput,
  SessionRef,
  SessionRepository,
  StudySession,
} from '../types';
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

export class SessionChangedError extends Error {
  constructor() {
    super('Esta Sessão foi alterada em outro dispositivo. Confira a versão atual.');
    this.name = 'SessionChangedError';
  }
}

export class SessionGoneError extends Error {
  constructor() {
    super('Esta Sessão não está mais disponível. Ela pode ter sido apagada em outro dispositivo.');
    this.name = 'SessionGoneError';
  }
}

export function requireValidSession(input: SessionInput, today: CalendarDate): SessionInput {
  const result = validateSession(input, today);
  if (!result.valid) {
    throw new SessionValidationError(Object.values(result.errors).join(' '));
  }
  return result.value;
}

export interface SessionService {
  update(session: StudySession, changes: SessionChanges, today: CalendarDate): Promise<void>;
  remove(session: SessionRef): Promise<void>;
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
    update: async (session, changes, today) => {
      const value = requireValidSession({ ...changes, subjectId: session.subjectId }, today);
      await repository.update(session, value);
    },
    remove: (session) => repository.remove(session),
    record: async (id, planId, input, block, today) => {
      await repository.record(id, planId, requireValidSession(input, today), block);
      if (block) {
        // A Sessão já foi gravada; se isto falhar, a próxima Volta é gerada ao abrir o Ciclo.
        await scheduling.loadCurrent(planId).catch(() => undefined);
      }
    },
  };
}
