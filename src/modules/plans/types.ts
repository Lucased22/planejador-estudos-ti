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

export interface PlanRepository {
  list(): Promise<Plan[]>;
  create(id: string, input: PlanInput): Promise<Plan>;
  update(id: string, input: PlanInput, expectedVersion: number): Promise<Plan>;
  activate(id: string): Promise<Plan>;
}
