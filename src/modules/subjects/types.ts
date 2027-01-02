export type TopicStatus = 'pending' | 'completed' | 'dismissed';

export interface VersionedRef {
  id: string;
  version: number;
}

export interface Topic extends VersionedRef {
  name: string;
  status: TopicStatus;
}

export interface SubjectInput {
  name: string;
  weight: number;
  difficulty: number;
}

export interface Subject extends VersionedRef, SubjectInput {
  isActive: boolean;
  topics: Topic[];
}

export type SubjectChanges = Partial<SubjectInput & { isActive: boolean }>;
export type TopicChanges = Partial<Pick<Topic, 'name'>>;
/** A conclusão passa pelo serviço de Revisões. */
export type ManualTopicStatus = Exclude<TopicStatus, 'completed'>;

export interface SubjectRepository {
  listByPlan(planId: string): Promise<Subject[]>;
  createSubject(id: string, planId: string, input: SubjectInput): Promise<void>;
  updateSubject(subject: VersionedRef, changes: SubjectChanges): Promise<void>;
  createTopic(id: string, subjectId: string, name: string): Promise<void>;
  updateTopic(topic: VersionedRef, changes: TopicChanges): Promise<void>;
  setTopicStatus(topic: VersionedRef, status: ManualTopicStatus): Promise<void>;
}
