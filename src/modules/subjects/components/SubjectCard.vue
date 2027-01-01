<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useSubjectSaver } from '../composables/useSubjectSaver';
import {
  DIFFICULTY_OPTIONS,
  TOPIC_STATUS_LABELS,
  WEIGHT_OPTIONS,
  availableTopicActions,
} from '../services/subject-rules';
import type { Subject, SubjectInput, Topic, TopicStatus } from '../types';
import SubjectForm from './SubjectForm.vue';
import TopicForm from './TopicForm.vue';

const props = defineProps<{ subject: Subject }>();
const { saving, save, dismiss } = useSubjectSaver();

const root = ref<HTMLElement | null>(null);
const editedSubject = ref<Subject | null>(null);
const editedTopic = ref<Topic | null>(null);
let newTopicId = crypto.randomUUID();

const label = (options: { value: number; label: string }[], value: number) =>
  options.find((option) => option.value === value)?.label ?? String(value);
const summary = computed(() => {
  const { weight, difficulty, topics } = props.subject;
  const completed = topics.filter((topic) => topic.status === 'completed').length;
  const count =
    topics.length === 0 ? 'Sem Tópicos' : `${completed} de ${topics.length} Tópicos concluídos`;
  return `Peso ${label(WEIGHT_OPTIONS, weight)} · Dificuldade ${label(DIFFICULTY_OPTIONS, difficulty)} · ${count}`;
});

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

function updateSubject(input: SubjectInput) {
  const target = editedSubject.value!;
  void save({
    run: (service) => service.updateSubject(target, input),
    success: 'Disciplina salva.',
    onDone: closeSubject,
    onStale: closeSubject,
  });
}

function toggleActive() {
  const target = props.subject;
  void save({
    run: (service) => service.setSubjectActive(target, !target.isActive),
    success: target.isActive
      ? 'Disciplina desativada. Os Tópicos foram preservados.'
      : 'Disciplina ativada.',
    onDone: () => focusLater('[data-toggle-subject]'),
  });
}

function addTopic(name: string, reset: () => void) {
  const id = newTopicId;
  const done = () => {
    newTopicId = crypto.randomUUID();
    reset();
  };
  void save({
    run: (service) => service.createTopic(id, props.subject.id, name),
    success: 'Tópico adicionado.',
    onDone: done,
    onStale: done,
  });
}

function renameTopic(name: string) {
  const target = editedTopic.value!;
  void save({
    run: (service) => service.renameTopic(target, name),
    success: 'Tópico salvo.',
    onDone: closeTopic,
    onStale: closeTopic,
  });
}

function setStatus(topic: Topic, status: TopicStatus) {
  void save({
    run: (service) => service.setTopicStatus(topic, status),
    success: `Tópico marcado como ${TOPIC_STATUS_LABELS[status].toLowerCase()}.`,
    onDone: () => focusLater(`[data-topic="${topic.id}"] button`),
  });
}
</script>

<template>
  <li ref="root" class="subject-card" :class="{ 'subject-card--inactive': !subject.isActive }">
    <SubjectForm
      v-if="editedSubject"
      :initial="editedSubject"
      submit-label="Salvar Disciplina"
      :saving="saving"
      @submit="updateSubject"
      @cancel="closeSubject(); dismiss()"
    />
    <div v-else class="subject-card__header">
      <div class="subject-card__info">
        <h2 class="subject-card__title">
          {{ subject.name }}
          <span v-if="!subject.isActive" class="status-badge">Desativada</span>
        </h2>
        <p class="muted-text">{{ summary }}</p>
      </div>
      <div class="actions-row">
        <button
          type="button"
          class="button button--secondary"
          data-edit-subject
          :disabled="saving"
          :aria-label="`Editar Disciplina ${subject.name}`"
          @click="editedSubject = subject; dismiss()"
        >
          Editar
        </button>
        <button
          type="button"
          class="button button--secondary"
          data-toggle-subject
          :disabled="saving"
          :aria-label="`${subject.isActive ? 'Desativar' : 'Ativar'} Disciplina ${subject.name}`"
          @click="toggleActive"
        >
          {{ subject.isActive ? 'Desativar' : 'Ativar' }}
        </button>
      </div>
    </div>

    <details
      class="subject-card__topics" :open="topicsOpen"
      @toggle="topicsOpen = ($event.target as HTMLDetailsElement).open"
    >
      <summary>Tópicos ({{ subject.topics.length }})</summary>
      <p v-if="subject.topics.length === 0" class="muted-text">
        Esta Disciplina ainda não tem Tópicos.
      </p>
      <ol v-else class="topic-list">
        <li v-for="topic in subject.topics" :key="topic.id" :data-topic="topic.id">
          <TopicForm
            v-if="editedTopic?.id === topic.id"
            :initial="editedTopic.name"
            label="Nome do Tópico"
            submit-label="Salvar"
            :saving="saving"
            cancellable
            @submit="renameTopic"
            @cancel="closeTopic(); dismiss()"
          />
          <div v-else class="topic-item">
            <span class="topic-item__name" :class="`topic-item__name--${topic.status}`">
              {{ topic.name }}
              <span class="status-badge" :class="`status-badge--${topic.status}`">
                {{ TOPIC_STATUS_LABELS[topic.status] }}
              </span>
            </span>
            <div class="actions-row topic-item__actions">
              <button
                v-for="action in availableTopicActions(topic.status)"
                :key="action.target"
                type="button"
                class="button button--secondary"
                :disabled="saving"
                :aria-label="`${action.label} Tópico ${topic.name}`"
                @click="setStatus(topic, action.target)"
              >
                {{ action.label }}
              </button>
              <button
                type="button"
                class="button button--secondary"
                :data-edit-topic="topic.id"
                :disabled="saving"
                :aria-label="`Editar Tópico ${topic.name}`"
                @click="editedTopic = topic; dismiss()"
              >
                Editar
              </button>
            </div>
          </div>
        </li>
      </ol>
      <TopicForm
        :label="`Novo Tópico em ${subject.name}`"
        submit-label="Adicionar Tópico"
        :saving="saving"
        @submit="addTopic"
      />
    </details>
  </li>
</template>
