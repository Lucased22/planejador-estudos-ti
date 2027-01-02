import type { CalendarDate } from '@/modules/plans/types';
import { nextBlock, type NextBlock } from '@/modules/scheduling/services/block-rules';
import type { SchedulingService } from '@/modules/scheduling/services/scheduling-service';
import type { SubjectService } from '@/modules/subjects/services/subject-service';
import type { Subject } from '@/modules/subjects/types';
import type { BlockLink, SessionChanges, StudyTimer, TimerRef, TimerRepository } from '../types';
import { requireValidSession } from './session-service';

export class TimerExistsError extends Error {
  constructor() {
    super('Já existe um Cronômetro ativo. Finalize ou descarte esse Cronômetro antes.');
    this.name = 'TimerExistsError';
  }
}

export class TimerChangedError extends Error {
  constructor() {
    super('O Cronômetro foi alterado em outro dispositivo. Os dados foram recarregados.');
    this.name = 'TimerChangedError';
  }
}

export class TimerGoneError extends Error {
  constructor() {
    super('Este Cronômetro já foi finalizado ou descartado em outro dispositivo.');
    this.name = 'TimerGoneError';
  }
}

export interface TimerContext {
  subjects: Subject[];
  /** O Bloco medido, ou nulo se ele não está mais pendente. */
  timedBlock: NextBlock | null;
}

export interface TimerService {
  load(): Promise<StudyTimer | null>;
  loadContext(timer: StudyTimer): Promise<TimerContext>;
  start(id: string, planId: string, blockId: string): Promise<void>;
  pause(timer: TimerRef): Promise<void>;
  resume(timer: TimerRef): Promise<void>;
  finish(
    timer: StudyTimer,
    changes: SessionChanges,
    block: BlockLink | null,
    today: CalendarDate,
  ): Promise<void>;
  discard(timer: TimerRef): Promise<void>;
}

export function createTimerService(
  repository: TimerRepository,
  scheduling: Pick<SchedulingService, 'load' | 'loadCurrent'>,
  subjectService: Pick<SubjectService, 'listByPlan'>,
): TimerService {
  return {
    load: () => repository.load(),
    loadContext: async (timer) => {
      const [{ round }, subjects] = await Promise.all([
        scheduling.load(timer.planId),
        subjectService.listByPlan(timer.planId),
      ]);
      const blocks = (round?.blocks ?? []).filter((block) => block.id === timer.blockId);
      return { subjects, timedBlock: nextBlock(blocks, subjects) };
    },
    start: (id, planId, blockId) => repository.start(id, planId, blockId),
    pause: (timer) => repository.setPaused(timer, true),
    resume: (timer) => repository.setPaused(timer, false),
    finish: async (timer, changes, block, today) => {
      const value = requireValidSession({ ...changes, subjectId: timer.subjectId }, today);
      await repository.finish(timer, value, block);
      if (block) {
        // A Sessão já foi gravada; se isto falhar, a próxima Volta é gerada ao abrir o Ciclo.
        await scheduling.loadCurrent(timer.planId).catch(() => undefined);
      }
    },
    discard: (timer) => repository.discard(timer),
  };
}
