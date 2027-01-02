import type {
  Subject,
  SubjectInput,
  SubjectRepository,
  Topic,
  TopicStatus,
  VersionedRef,
} from '../types';
import { availableTopicActions, validateSubjectInput, validateTopicName } from './subject-rules';

export class SubjectValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SubjectValidationError';
  }
}

export class DuplicateSubjectError extends Error {
  constructor() {
    super('Já existe uma Disciplina com este nome neste Plano.');
    this.name = 'DuplicateSubjectError';
  }
}

export class StaleRecordError extends Error {
  constructor() {
    super('Este item foi alterado em outro dispositivo. Os dados foram recarregados.');
    this.name = 'StaleRecordError';
  }
}

export class RecordUnavailableError extends Error {
  constructor() {
    super('Este item não está mais disponível para alteração.');
    this.name = 'RecordUnavailableError';
  }
}

export interface SubjectService {
  listByPlan(planId: string): Promise<Subject[]>;
  createSubject(id: string, planId: string, input: SubjectInput): Promise<void>;
  updateSubject(subject: VersionedRef, input: SubjectInput): Promise<void>;
  setSubjectActive(subject: VersionedRef, isActive: boolean): Promise<void>;
  createTopic(id: string, subjectId: string, name: string): Promise<void>;
  renameTopic(topic: VersionedRef, name: string): Promise<void>;
  setTopicStatus(topic: Topic, status: TopicStatus): Promise<void>;
}

export function validSubject(input: SubjectInput): SubjectInput {
  const result = validateSubjectInput(input);
  if (!result.valid) throw new SubjectValidationError(Object.values(result.errors).join(' '));
  return result.value;
}

function validTopic(name: string): string {
  const result = validateTopicName(name);
  if (!result.valid) throw new SubjectValidationError(result.error);
  return result.value;
}

export function createSubjectService(repository: SubjectRepository): SubjectService {
  return {
    listByPlan: (planId) => repository.listByPlan(planId),
    createSubject: async (id, planId, input) =>
      repository.createSubject(id, planId, validSubject(input)),
    updateSubject: async (subject, input) =>
      repository.updateSubject(subject, validSubject(input)),
    setSubjectActive: (subject, isActive) => repository.updateSubject(subject, { isActive }),
    createTopic: async (id, subjectId, name) =>
      repository.createTopic(id, subjectId, validTopic(name)),
    renameTopic: async (topic, name) =>
      repository.updateTopic(topic, { name: validTopic(name) }),
    setTopicStatus: async (topic, status) => {
      if (!availableTopicActions(topic.status).some((action) => action.target === status)) {
        throw new SubjectValidationError('Reabra o Tópico antes de mudar o estado.');
      }
      if (status === 'completed') {
        throw new SubjectValidationError('A conclusão do Tópico deve agendar as Revisões.');
      }
      await repository.setTopicStatus(topic, status);
    },
  };
}
