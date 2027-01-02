import type { Plan, PlanInput, PlanModel, PlanRepository } from '../types';
import { validatePlanModel } from './plan-model-rules';
import {
  DELETION_NAME_MISMATCH,
  confirmsDeletion,
  validatePlanInput,
  type PlanErrors,
} from './plan-rules';

export class PlanValidationError extends Error {
  constructor(readonly errors: PlanErrors) {
    super(Object.values(errors).join(' '));
    this.name = 'PlanValidationError';
  }
}

export class PlanModelValidationError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'PlanModelValidationError';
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

export class PlanHasTimerError extends Error {
  constructor() {
    super('Finalize ou descarte o Cronômetro deste Plano na tela Início antes de arquivá-lo. Se não houver Plano ativo, torne este Plano ativo para ver o Cronômetro.');
    this.name = 'PlanHasTimerError';
  }
}

export interface PlanService {
  listArchived(): Promise<Plan[]>;
  archive(plan: Pick<Plan, 'id' | 'version'>): Promise<void>;
  /** Exclui definitivamente um Plano arquivado. */
  remove(plan: Pick<Plan, 'id' | 'name'>, confirmation: string): Promise<void>;
  list(): Promise<Plan[]>;
  create(id: string, input: PlanInput): Promise<Plan>;
  createFromModel(id: string, model: PlanModel): Promise<Plan>;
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
    createFromModel: async (id, model) => {
      const result = validatePlanModel(model);
      if (!result.valid) {
        throw new PlanModelValidationError(result.errors);
      }
      return repository.createFromModel(id, result.model);
    },
    update: async (plan, input) => repository.update(plan.id, validated(input), plan.version),
    activate: (id) => repository.activate(id),
    listArchived: () => repository.listArchived(),
    archive: (plan) => repository.archive(plan.id, plan.version),
    remove: async (plan, confirmation) => {
      if (!confirmsDeletion(plan.name, confirmation)) {
        throw new PlanValidationError({ name: DELETION_NAME_MISMATCH });
      }
      await repository.remove(plan.id, confirmation);
    },
  };
}
