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

export interface SessionRepository {
  listByPlan(planId: string): Promise<StudySession[]>;
  record(id: string, planId: string, input: SessionInput, block: BlockLink | null): Promise<void>;
}
