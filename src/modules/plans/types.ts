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
