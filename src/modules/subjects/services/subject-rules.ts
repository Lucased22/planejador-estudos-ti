import type { Subject, SubjectInput, Topic, TopicStatus } from '../types';

const NAME_MAX_LENGTH = 200;

export const DEFAULT_WEIGHT = 3;
export const DEFAULT_DIFFICULTY = 2;

export const WEIGHT_OPTIONS = [
  { value: 1, label: '1 – pouco cobrado' },
  { value: 2, label: '2' },
  { value: 3, label: '3 – cobrança média' },
  { value: 4, label: '4' },
  { value: 5, label: '5 – muito cobrado' },
];

export const DIFFICULTY_OPTIONS = [
  { value: 1, label: '1 – tenho boa base' },
  { value: 2, label: '2 – base parcial' },
  { value: 3, label: '3 – pouca ou nenhuma base' },
];

export const TOPIC_STATUS_LABELS: Record<TopicStatus, string> = {
  pending: 'Pendente',
  completed: 'Concluído',
  dismissed: 'Dispensado',
};

export type SubjectErrors = Partial<Record<keyof SubjectInput, string>>;

function nameError(name: string, owner: string): string | null {
  if (!name) return `Informe o nome ${owner}.`;
  if ([...name].length > NAME_MAX_LENGTH) {
    return `O nome ${owner} deve ter no máximo ${NAME_MAX_LENGTH} caracteres.`;
  }
  return null;
}

function inRange(value: number, max: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= max;
}

export function validateSubjectInput(
  input: SubjectInput,
): { valid: true; value: SubjectInput } | { valid: false; errors: SubjectErrors } {
  const name = input.name.trim();
  const errors: SubjectErrors = {};
  const invalidName = nameError(name, 'da Disciplina');
  if (invalidName) errors.name = invalidName;
  if (!inRange(input.weight, 5)) errors.weight = 'O peso deve ser um número inteiro de 1 a 5.';
  if (!inRange(input.difficulty, 3)) {
    errors.difficulty = 'A dificuldade deve ser um número inteiro de 1 a 3.';
  }
  return Object.keys(errors).length > 0
    ? { valid: false, errors }
    : { valid: true, value: { name, weight: input.weight, difficulty: input.difficulty } };
}

export function validateTopicName(
  raw: string,
): { valid: true; value: string } | { valid: false; error: string } {
  const name = raw.trim();
  const error = nameError(name, 'do Tópico');
  return error ? { valid: false, error } : { valid: true, value: name };
}

export function describeTopicProgress(topics: Pick<Topic, 'status'>[]): string {
  if (topics.length === 0) return 'Sem Tópicos';
  const studied = topics.filter((topic) => topic.status !== 'dismissed');
  if (studied.length === 0) return 'Todos os Tópicos dispensados';
  const completed = studied.filter((topic) => topic.status === 'completed').length;
  return `${completed} de ${studied.length} ${studied.length === 1 ? 'Tópico concluído' : 'Tópicos concluídos'}`;
}

/** Nomes de Disciplinas e Tópicos por id. */
export function subjectAndTopicNames(subjects: Subject[]): Map<string, string> {
  return new Map(
    subjects.flatMap((s) => [
      [s.id, s.name] as const,
      ...s.topics.map((t) => [t.id, t.name] as const),
    ]),
  );
}

export interface TopicAction {
  label: string;
  target: TopicStatus;
}

export function availableTopicActions(status: TopicStatus): TopicAction[] {
  return status === 'pending'
    ? [
        { label: 'Concluir', target: 'completed' },
        { label: 'Dispensar', target: 'dismissed' },
      ]
    : [{ label: 'Reabrir', target: 'pending' }];
}
