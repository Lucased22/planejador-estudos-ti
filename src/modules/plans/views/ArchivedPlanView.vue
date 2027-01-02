<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { getArchivedPlanService } from '@/infrastructure/supabase';
import { formatMinutes } from '@/modules/scheduling/services/cycle-rules';
import {
  SESSION_TYPE_LABELS,
  describeAccuracy,
  summarizeSessions,
} from '@/modules/study-sessions/services/session-rules';
import {
  TOPIC_STATUS_LABELS,
  subjectAndTopicNames,
} from '@/modules/subjects/services/subject-rules';
import LoadState from '@/shared/LoadState.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import ExamDate from '../components/ExamDate.vue';
import type { ArchivedPlanHistory } from '../services/archived-plan-service';
import { formatExamDate } from '../services/plan-rules';

const PAGE = 50;
const limit = ref(PAGE);
const planId = String(useRoute().params.id);
const { data, loaded, loadError, reload } = useRemoteData<ArchivedPlanHistory | null>(
  () => getArchivedPlanService().load(planId),
  null,
  'Não foi possível carregar o histórico do Plano.',
);
const names = computed(() => subjectAndTopicNames(data.value?.subjects ?? []));
const totals = computed(() => summarizeSessions(data.value?.sessions ?? []));
</script>

<template>
  <section class="card" aria-labelledby="titulo-historico">
    <div class="page-header">
      <div class="subject-card__info">
        <h1 id="titulo-historico" class="card__title">Histórico do Plano</h1>
        <p v-if="data" class="muted-text subject-page__plan">
          {{ data.plan.name }} <span class="status-badge">Arquivado</span>
        </p>
      </div>
      <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
    </div>

    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />

    <p v-if="loaded && !data" role="alert">Este Plano arquivado não está mais disponível.</p>

    <template v-if="data">
      <p class="muted-text">
        <ExamDate :date="data.plan.examDate" /> · Somente consulta.
      </p>

      <section class="model-section" aria-labelledby="historico-sessoes">
        <h2 id="historico-sessoes" class="model-section__title">Sessões</h2>
        <p v-if="data.sessions.length === 0">Nenhuma Sessão registrada.</p>
        <template v-else>
          <p class="muted-text">
            Total: {{ formatMinutes(totals.minutes) }} · Aproveitamento:
            {{ describeAccuracy(totals.answered, totals.correct) }}
          </p>
          <ul class="plan-list">
            <li v-for="session in data.sessions.slice(0, limit)" :key="session.id" class="plan-item cycle-share">
              <div class="plan-item__info">
                <p class="plan-name">
                  {{ names.get(session.subjectId) }}
                  <template v-if="session.topicId">· {{ names.get(session.topicId) }}</template>
                  <span v-if="session.blockId" class="status-badge">Bloco do Ciclo</span>
                </p>
                <p class="muted-text">
                  {{ formatExamDate(session.date) }} · {{ SESSION_TYPE_LABELS[session.type] }}
                  <template v-if="session.answered !== null">
                    · {{ session.correct }} de {{ session.answered }} questões ({{
                      describeAccuracy(session.answered, session.correct ?? 0)
                    }})
                  </template>
                </p>
              </div>
              <strong>{{ formatMinutes(session.minutes) }}</strong>
            </li>
          </ul>
          <button
            v-if="data.sessions.length > limit"
            type="button"
            class="button button--secondary"
            @click="limit += PAGE"
          >
            Mostrar mais
          </button>
        </template>
      </section>

      <section class="model-section" aria-labelledby="historico-revisoes">
        <h2 id="historico-revisoes" class="model-section__title">Revisões pendentes</h2>
        <p v-if="data.reviews.length === 0">Nenhuma Revisão pendente.</p>
        <ul v-else class="plan-list">
          <li v-for="review in data.reviews" :key="review.id" class="plan-item cycle-share">
            <div class="plan-item__info">
              <p class="plan-name">{{ names.get(review.topicId) }}</p>
              <p class="muted-text">{{ names.get(review.subjectId) }}</p>
            </div>
            <span>{{ formatExamDate(review.dueDate) }}</span>
          </li>
        </ul>
      </section>

      <section class="model-section" aria-labelledby="historico-disciplinas">
        <h2 id="historico-disciplinas" class="model-section__title">Disciplinas</h2>
        <p v-if="data.subjects.length === 0">Nenhuma Disciplina cadastrada.</p>
        <details v-for="subject in data.subjects" :key="subject.id" class="subject-card__topics">
          <summary>
            {{ subject.name }} ({{ subject.topics.length }}
            {{ subject.topics.length === 1 ? 'Tópico' : 'Tópicos' }})
            <span v-if="!subject.isActive" class="status-badge">Desativada</span>
          </summary>
          <ol class="topic-list cycle-order">
            <li v-for="topic in subject.topics" :key="topic.id">
              {{ topic.name }}
              <span class="status-badge" :class="`status-badge--${topic.status}`">
                {{ TOPIC_STATUS_LABELS[topic.status] }}
              </span>
            </li>
          </ol>
        </details>
      </section>
    </template>
  </section>
</template>
