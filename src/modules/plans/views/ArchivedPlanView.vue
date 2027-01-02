<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import EmptyState from '@/shared/EmptyState.vue';
import PageHeader from '@/shared/PageHeader.vue';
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
  <section aria-labelledby="titulo-historico">
    <PageHeader title-id="titulo-historico" title="Histórico do Plano">
      <template v-if="data" #subtitle>
        {{ data.plan.name }} <span class="badge">Arquivado</span>
        <br /><ExamDate :date="data.plan.examDate" /> · Somente consulta.
      </template>
      <RouterLink to="/planos" class="button button--secondary more">
        <AppIcon name="back" :size="16" />Voltar para Planos
      </RouterLink>
    </PageHeader>

    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />

    <EmptyState v-if="loaded && !data" alert message="Este Plano arquivado não está mais disponível." />

    <template v-if="data">
      <dl class="stats">
        <div class="stat"><dt>Tempo estudado</dt><dd>{{ formatMinutes(totals.minutes) }}</dd></div>
        <div class="stat">
          <dt>Aproveitamento</dt>
          <dd>{{ describeAccuracy(totals.answered, totals.correct) }}</dd>
        </div>
        <div class="stat"><dt>Sessões</dt><dd>{{ data.sessions.length }}</dd></div>
      </dl>
      <div class="grid--main grid">
        <section class="card" aria-labelledby="historico-sessoes">
          <h2 id="historico-sessoes" class="card__title">Sessões</h2>
          <p v-if="data.sessions.length === 0" class="muted-text">Nenhuma Sessão registrada.</p>
          <template v-else>
            <ul class="list">
              <li v-for="session in data.sessions.slice(0, limit)" :key="session.id" class="list-item">
                <div class="list-item__info">
                  <p class="item-title">
                    {{ names.get(session.subjectId) }}
                    <span v-if="session.blockId" class="badge">Bloco do Ciclo</span>
                  </p>
                  <p v-if="session.topicId">{{ names.get(session.topicId) }}</p>
                  <p class="muted-text small-text">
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

        <div class="stack">
          <section class="card" aria-labelledby="historico-revisoes">
            <h2 id="historico-revisoes" class="card__title">Revisões pendentes</h2>
            <p v-if="data.reviews.length === 0" class="muted-text">Nenhuma Revisão pendente.</p>
            <ul v-else class="list">
              <li v-for="review in data.reviews" :key="review.id" class="list-item">
                <div class="list-item__info">
                  <p class="item-title">{{ names.get(review.topicId) }}</p>
                  <p class="muted-text">{{ names.get(review.subjectId) }}</p>
                </div>
                <span>{{ formatExamDate(review.dueDate) }}</span>
              </li>
            </ul>
          </section>

          <section class="card" aria-labelledby="historico-disciplinas">
            <h2 id="historico-disciplinas" class="card__title">Disciplinas</h2>
            <p v-if="data.subjects.length === 0" class="muted-text">Nenhuma Disciplina cadastrada.</p>
            <details v-for="subject in data.subjects" :key="subject.id" class="disclosure">
              <summary>
                {{ subject.name }} ({{ subject.topics.length }}
                {{ subject.topics.length === 1 ? 'Tópico' : 'Tópicos' }})
                <span v-if="!subject.isActive" class="badge">Desativada</span>
              </summary>
              <ol class="numbered-list">
                <li v-for="topic in subject.topics" :key="topic.id">
                  {{ topic.name }}
                  <span class="badge" :class="{ 'badge--success': topic.status === 'completed' }">
                    {{ TOPIC_STATUS_LABELS[topic.status] }}
                  </span>
                </li>
              </ol>
            </details>
          </section>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.more {
  margin-top: var(--space-4);
}

.disclosure {
  border-top: 1px solid var(--color-border);
  overflow-wrap: anywhere;
}
</style>
