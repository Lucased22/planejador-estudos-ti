import type { CalendarDate } from '@/modules/plans/types';

export type SessionType = 'theory' | 'questions' | 'review' | 'mock_exam';

export interface SessionInput {
  subjectId: string;
  topicId: string | null;
  type: SessionType;
  date: CalendarDate;
  minutes: number;
  answered: number | null;
  correct: number | null;
}

export interface StudySession extends SessionInput {
  id: string;
  blockId: string | null;
  version: number;
}

export interface BlockLink {
  id: string;
  version: number;
  /** Em Sessão parcial, mantém o restante como próximo Bloco. */
  keepRemainder: boolean;
}

export type SessionChanges = Omit<SessionInput, 'subjectId'>;
export type SessionRef = Pick<StudySession, 'id' | 'version'>;

export interface TimerClock {
  /** Instante em ms do trecho em andamento; nulo quando pausado. */
  startedAt: number | null;
  accumulatedSeconds: number;
}

export interface StudyTimer extends TimerClock {
  /** Também é o id da Sessão gerada ao finalizar. */
  id: string;
  planId: string;
  subjectId: string;
  blockId: string | null;
  blockMinutes: number;
  createdAt: number;
  /** Diferença em ms a somar ao relógio do dispositivo. */
  clockOffset: number;
  version: number;
}

export type TimerRef = Pick<StudyTimer, 'id' | 'version'>;

export interface TimedSession {
  timer: StudyTimer;
  date: CalendarDate;
  seconds: number;
}

export interface TimerRepository {
  load(): Promise<StudyTimer | null>;
  start(id: string, planId: string, blockId: string): Promise<void>;
  setPaused(timer: TimerRef, paused: boolean): Promise<void>;
  finish(timer: TimerRef, changes: SessionChanges, block: BlockLink | null): Promise<void>;
  discard(timer: TimerRef): Promise<void>;
}

export interface SessionRepository {
  update(session: SessionRef, changes: SessionChanges): Promise<void>;
  remove(session: SessionRef): Promise<void>;
  listByPlan(planId: string): Promise<StudySession[]>;
  record(id: string, planId: string, input: SessionInput, block: BlockLink | null): Promise<void>;
}
