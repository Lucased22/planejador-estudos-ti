<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { getReviewService, getSchedulingService } from '@/infrastructure/supabase';
import { useCurrentDay } from '@/modules/auth/composables/useCurrentDay';
import RecalculationPreview from '@/modules/scheduling/components/RecalculationPreview.vue';
import { affectsCycle } from '@/modules/scheduling/services/recalculation';
import type { SubjectChangePreview } from '@/modules/scheduling/types';
import { useSubjectSaver, type SaveRequest } from '../composables/useSubjectSaver';
import {
  DIFFICULTY_OPTIONS,
  TOPIC_STATUS_LABELS,
  WEIGHT_OPTIONS,
  availableTopicActions,
  describeTopicProgress,
} from '../services/subject-rules';
import type { Subject, SubjectChanges, SubjectInput, Topic, TopicStatus } from '../types';
import SubjectForm from './SubjectForm.vue';
import TopicForm from './TopicForm.vue';

const props = defineProps<{ subject: Subject; subjects: Subject[]; planId: string }>();
const currentDay = useCurrentDay();
const { saving, save, saveWithConfirmation, dismiss } = useSubjectSaver();

const root = ref<HTMLElement | null>(null);
const editedSubject = ref<Subject | null>(null);
const editedTopic = ref<Topic | null>(null);
let pendingTopic: { id: string; name: string } | null = null;

const label = (options: { value: number; label: string }[], value: number) =>
  options.find((option) => option.value === value)?.label ?? String(value);
const studied = computed(() => props.subject.topics.filter((t) => t.status !== 'dismissed'));
const completed = computed(() => studied.value.filter((t) => t.status === 'completed').length);

const topicsOpen = ref(props.subject.topics.length === 0);

async function focusLater(selector: string) {
  if (saving.value) {
    await new Promise<void>((resolve) => {
      const stop = watch(saving, () => {
        stop();
        resolve();
      });
    });
  }
  await nextTick();
  root.value?.querySelector<HTMLElement>(selector)?.focus();
}

function closeSubject() {
  editedSubject.value = null;
  focusLater('[data-edit-subject]');
}

function closeTopic() {
  const id = editedTopic.value?.id;
  editedTopic.value = null;
  focusLater(`[data-edit-topic="${id}"]`);
}

const recalculation = shallowRef<{ preview: SubjectChangePreview; request: SaveRequest } | null>(
  null,
);

function changeSubject(target: Subject, changes: SubjectChanges, request: SaveRequest) {
  if (!affectsCycle(target, changes)) {
    void save(request);
    return;
  }
  void saveWithConfirmation(request, async () => {
    const preview = await getSchedulingService().previewSubjectChange(props.planId, target, changes);
    return preview && ((checked) => (recalculation.value = { preview, request: checked }));
  });
}

function confirmRecalculation() {
  const { preview, request } = recalculation.value!;
  void save({
    ...request,
    run: () => getSchedulingService().confirmSubjectChange(preview),
    success: `${request.success} Ciclo recalculado.`,
    onSettled: () => {
      recalculation.value = null;
      request.onSettled?.();
    },
  });
}

function cancelRecalculation() {
  recalculation.value = null;
  dismiss();
  focusLater(editedSubject.value ? 'form button[type="submit"]' : '[data-toggle-subject]');
}

function updateSubject(input: SubjectInput) {
  const target = editedSubject.value!;
  changeSubject(target, input, {
    run: (service) => service.updateSubject(target, input),
    success: 'Disciplina salva.',
    onSettled: closeSubject,
  });
}

function toggleActive() {
  const target = props.subject;
  changeSubject(target, { isActive: !target.isActive }, {
    run: (service) => service.setSubjectActive(target, !target.isActive),
    success: target.isActive
      ? 'Disciplina desativada. Os Tópicos foram preservados.'
      : 'Disciplina ativada.',
    onSettled: () => focusLater('[data-toggle-subject]'),
  });
}

function addTopic(name: string, reset: () => void) {
  // O id só é reaproveitado para o mesmo nome, para não sobrescrever um Tópico já gravado.
  if (pendingTopic?.name !== name) pendingTopic = { id: crypto.randomUUID(), name };
  const { id } = pendingTopic;
  void save({
    run: (service) => service.createTopic(id, props.subject.id, name),
    success: 'Tópico adicionado.',
    onSettled: () => {
      pendingTopic = null;
      reset();
    },
  });
}

function renameTopic(name: string) {
  const target = editedTopic.value!;
  void save({
    run: (service) => service.renameTopic(target, name),
    success: 'Tópico salvo.',
    onSettled: closeTopic,
  });
}

function setStatus(topic: Topic, status: TopicStatus) {
  const onDone = () => focusLater(`[data-topic="${topic.id}"] button`);
  if (status === 'completed') {
    const completion = { id: crypto.randomUUID(), completedOn: currentDay() };
    void save({
      run: () => getReviewService().completeTopic(props.planId, props.subject.id, topic, completion),
      success: 'Tópico concluído e Revisões agendadas.',
      onDone,
    });
    return;
  }
  void save({
    run: (service) => service.setTopicStatus(topic, status),
    success:
      topic.status === 'completed'
        ? 'Tópico reaberto. As Revisões pendentes dele foram dispensadas.'
        : `Tópico marcado como ${TOPIC_STATUS_LABELS[status].toLowerCase()}.`,
    onDone,
  });
}
</script>

<template>
  <li ref="root" class="card" :class="{ 'card--muted is-inactive': !subject.isActive }">
    <div v-if="editedSubject" v-show="!recalculation" class="panel">
      <SubjectForm
        :initial="editedSubject"
        submit-label="Salvar Disciplina"
        :saving="saving"
        @submit="updateSubject"
        @cancel="closeSubject(); dismiss()"
      />
    </div>
    <div v-else class="split">
      <div class="split__main">
        <h2 class="subject-card__title">
          {{ subject.name }}
          <span v-if="!subject.isActive" class="badge">Desativada</span>
        </h2>
        <p class="actions-row subject-meta">
          <span class="badge">Peso {{ label(WEIGHT_OPTIONS, subject.weight) }}</span>
          <span class="badge">Dificuldade {{ label(DIFFICULTY_OPTIONS, subject.difficulty) }}</span>
          <span class="muted-text small-text">{{ describeTopicProgress(subject.topics) }}</span>
        </p>
      </div>
      <div v-if="!recalculation" class="actions-row">
        <button
          type="button"
          class="button button--secondary button--sm"
          data-edit-subject
          :disabled="saving"
          :aria-label="`Editar Disciplina ${subject.name}`"
          @click="editedSubject = subject; dismiss()"
        >
          <AppIcon name="edit" :size="15" />Editar
        </button>
        <button
          type="button"
          class="button button--ghost button--sm"
          data-toggle-subject
          :disabled="saving"
          :aria-label="`${subject.isActive ? 'Desativar' : 'Ativar'} Disciplina ${subject.name}`"
          @click="toggleActive"
        >
          {{ subject.isActive ? 'Desativar' : 'Ativar' }}
        </button>
      </div>
    </div>

    <div v-if="studied.length > 0 && !editedSubject" class="progress progress--success" aria-hidden="true">
      <span :style="{ width: `${ (completed / studied.length) * 100}%` }"></span>
    </div>

    <RecalculationPreview
      v-if="recalculation"
      :preview="recalculation.preview"
      :subjects="subjects"
      :saving="saving"
      @confirm="confirmRecalculation"
      @cancel="cancelRecalculation"
    />

    <details
      class="disclosure" :open="topicsOpen"
      @toggle="topicsOpen = ($event.target as HTMLDetailsElement).open"
    >
      <summary>Tópicos ({{ subject.topics.length }})</summary>
      <p v-if="subject.topics.length === 0" class="muted-text">
        Esta Disciplina ainda não tem Tópicos.
      </p>
      <ol v-else class="list topics">
        <li v-for="(topic, index) in subject.topics" :key="topic.id" :data-topic="topic.id">
          <TopicForm
            v-if="editedTopic?.id === topic.id"
            :initial="editedTopic.name"
            label="Nome do Tópico"
            submit-label="Salvar"
            :saving="saving"
            editing
            @submit="renameTopic"
            @cancel="closeTopic(); dismiss()"
          />
          <div v-else class="topic-item">
            <span class="topic-number muted-text numeric">{{ index + 1 }}</span>
            <span class="topic-item__name" :class="`topic-item__name--${topic.status}`">
              {{ topic.name }}
              <span class="badge" :class="{ 'badge--success': topic.status === 'completed' }">
                {{ TOPIC_STATUS_LABELS[topic.status] }}
              </span>
            </span>
            <div class="topic-actions">
              <button
                v-for="action in availableTopicActions(topic.status)"
                :key="action.target"
                type="button"
                class="button button--sm"
                :class="action.target === 'completed' ? 'button--secondary' : 'button--ghost'"
                :disabled="saving"
                :aria-label="`${action.label} Tópico ${topic.name}`"
                @click="setStatus(topic, action.target)"
              >
                {{ action.label }}
              </button>
              <button
                type="button"
                class="button button--ghost button--sm button--icon"
                title="Editar"
                :data-edit-topic="topic.id"
                :disabled="saving"
                :aria-label="`Editar Tópico ${topic.name}`"
                @click="editedTopic = topic; dismiss()"
              >
                <AppIcon name="edit" :size="16" />
              </button>
            </div>
          </div>
        </li>
      </ol>
      <div class="panel">
        <TopicForm
          :label="`Novo Tópico em ${subject.name}`"
          submit-label="Adicionar Tópico"
          :saving="saving"
          @submit="addTopic"
        />
      </div>
    </details>
  </li>
</template>

<style scoped>
.subject-card__title {
  margin: 0;
  font-size: var(--text-lg);
}

.is-inactive .subject-card__title,
.topic-item__name--dismissed {
  color: var(--color-text-muted);
}

.subject-meta {
  margin: var(--space-2) 0 0;
}

.subject-meta .badge {
  margin: 0;
}

.progress {
  margin-top: var(--space-3);
}

.disclosure {
  margin-top: var(--space-2);
}

.topics {
  margin-bottom: var(--space-4);
}

.topics > li {
  padding: var(--space-2) 0;
  border-top: 1px solid var(--color-border);
}

.topic-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
}

.topic-number {
  min-width: 1.5rem;
  font-size: var(--text-sm);
}

.topic-item__name {
  flex: 1 1 14rem;
  min-width: 0;
  overflow-wrap: anywhere;
}

.topic-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-left: auto;
}

.panel :deep(.topic-form) {
  margin-top: 0;
}
</style>
