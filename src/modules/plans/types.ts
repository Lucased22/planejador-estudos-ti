/** Data de calendário no formato AAAA-MM-DD, sem fuso. */
export type CalendarDate = string;

export interface Plan {
  id: string;
  name: string;
  examDate: CalendarDate | null;
  isActive: boolean;
  version: number;
}

export interface PlanInput {
  name: string;
  examDate: CalendarDate | null;
}

export interface PlanModelSubject {
  name: string;
  weight: number;
  difficulty: number;
  topics: string[];
}

/** Formato de docs/modelo-de-plano.md. */
export interface PlanModel {
  schema_version: number;
  name: string;
  exam_date: CalendarDate | null;
  subjects: PlanModelSubject[];
}

export interface PlanRepository {
  list(): Promise<Plan[]>;
  create(id: string, input: PlanInput): Promise<Plan>;
  createFromModel(id: string, model: PlanModel): Promise<Plan>;
  update(id: string, input: PlanInput, expectedVersion: number): Promise<Plan>;
  activate(id: string): Promise<Plan>;
  listArchived(): Promise<Plan[]>;
  archive(id: string, expectedVersion: number): Promise<void>;
  remove(id: string, confirmation: string): Promise<void>;
}

/** Formato de docs/exportacao-e-restauracao.md. */
type ItemStatus = 'pending' | 'completed' | 'dismissed';

export interface ExportedPlan {
  id: string;
  name: string;
  exam_date: CalendarDate | null;
  is_active: boolean;
  archived_at: string | null;
  created_at: string;
  availability: { minutes: number[]; block_minutes: number; review_minutes: number } | null;
  review_intervals: number[] | null;
  subjects: {
    id: string;
    name: string;
    weight: number;
    difficulty: number;
    is_active: boolean;
    topics: { id: string; name: string; status: ItemStatus }[];
  }[];
  cycle_items: {
    id: string;
    subject_id: string;
    round_number: number;
    position: number;
    duration_minutes: number;
    status: 'pending' | 'completed';
  }[];
  study_sessions: {
    id: string;
    subject_id: string;
    topic_id: string | null;
    cycle_item_id: string | null;
    type: 'theory' | 'questions' | 'review' | 'mock_exam';
    studied_on: CalendarDate;
    duration_minutes: number;
    questions_answered: number | null;
    questions_correct: number | null;
    created_at: string;
  }[];
  topic_completions: { id: string; subject_id: string; topic_id: string; completed_on: CalendarDate }[];
  reviews: {
    id: string;
    subject_id: string;
    topic_id: string;
    completion_id: string;
    interval_days: number;
    due_on: CalendarDate;
    status: ItemStatus;
    session_id: string | null;
  }[];
}

export interface DataExport {
  format: 'planejador-estudos-ti/export';
  schema_version: 1;
  exported_at: string;
  profile: { timezone: string } | null;
  plans: ExportedPlan[];
}

export interface ExportRepository {
  load(): Promise<DataExport>;
  /** Repetir o mesmo `restoreId` não cria outros Planos. */
  restore(restoreId: string, plans: ExportedPlan[]): Promise<void>;
}
