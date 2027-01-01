import type { Plan, PlanInput, PlanRepository } from '../types';
import { validatePlanInput, type ErrorAlerts } from './plan-rules';

export class PlanValidationError extends Error {
  constructor(readonly errors: ErrorAlerts) {
    super(Object.values(errors).join(' '));
    this.name = 'PlanValidationError';
  }
}

export class PlanConflictError extends Error {
  constructor() {
    super('Este Plano foi alterado em outro dispositivo. Os dados foram recarregados.');
    this.name = 'PlanConflictError';
  }
}

export class PlanUnavailableError extends Error {
  constructor() {
    super('Este Plano não está mais disponível.');
    this.name = 'PlanUnavailableError';
  }
}

export interface PlanService {
  list(): Promise<Plan[]>;
  create(id: string, input: PlanInput): Promise<Plan>;
  update(plan: Pick<Plan, 'id' | 'version'>, input: PlanInput): Promise<Plan>;
  activate(id: string): Promise<Plan>;
}

function validated(input: PlanInput): PlanInput {
  const result = validatePlanInput(input);
  if (!result.valid) {
    throw new PlanValidationError(result.errors);
  }
  return result.value;
}

export function createPlanService(repository: PlanRepository): PlanService {
  return {
    list: () => repository.list(),
    create: async (id, input) => {
      const value = validated(input);
      const created = await repository.create(id, value);
      if (created.name === value.name && created.examDate === value.examDate) {
        return created;
      }
      // Uma tentativa anterior com o mesmo id gravou outros valores.
      if (created.version !== 1) {
        throw new PlanConflictError();
      }
      return repository.update(id, value, created.version);
    },
    update: async (plan, input) => repository.update(plan.id, validated(input), plan.version),
    activate: (id) => repository.activate(id),
  };
}
