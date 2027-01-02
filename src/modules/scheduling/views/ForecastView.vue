<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';
import {
  getPlanService,
  getReviewService,
  getSchedulingService,
  getSubjectService,
} from '@/infrastructure/supabase';
import { subjectAndTopicNames } from '@/modules/subjects/services/subject-rules';
import type { Review } from '@/modules/reviews/types';
import { detectBrowserTimezone } from '@/modules/auth/services/timezone';
import { formatExamDate } from '@/modules/plans/services/plan-rules';
import type { Plan } from '@/modules/plans/types';
import type { Subject } from '@/modules/subjects/types';
import LoadState from '@/shared/LoadState.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import { WEEKDAYS, weeklyMinutes } from '../services/cycle-rules';
import { forecastForPlan, formatForecastDate } from '../services/forecast';
import type { Schedule } from '../types';

const planId = String(useRoute().params.id);
const authStore = useAuthStore();

interface PageData extends Schedule {
  plan: Plan | null;
  subjects: Subject[];
  reviews: Review[];
  now: Date;
}

const empty: PageData = { plan: null, subjects: [], reviews: [], availability: null, round: null, now: new Date() };

const { data, loaded, loadError, reload } = useRemoteData<PageData>(
  async () => {
    const plan = (await getPlanService().list()).find((item) => item.id === planId);
    if (!plan) return empty;
    const [subjects, schedule, reviews] = await Promise.all([
      getSubjectService().listByPlan(planId),
      getSchedulingService().loadCurrent(planId),
      getReviewService().listPending(planId),
    ]);
    return { plan, subjects, reviews, ...schedule, now: new Date() };
  },
  empty,
  'Não foi possível carregar a Previsão.',
);

const names = computed(() => new Map(data.value.subjects.map((s) => [s.id, s.name])));

const forecast = computed(() => {
  const { plan, subjects, now } = data.value;
  if (!plan?.isActive) return null;
  const timezone = authStore.profile?.timezone ?? detectBrowserTimezone();
  const labels = subjectAndTopicNames(subjects);
  const reviews = data.value.reviews.map((review) => ({
    id: review.id,
    dueDate: review.dueDate,
    label: `${labels.get(review.topicId)} (${labels.get(review.subjectId)})`,
  }));
  return forecastForPlan(data.value, subjects, plan.examDate, now, timezone, reviews);
});
const hasAvailability = computed(() => weeklyMinutes(data.value.availability?.minutes ?? []) > 0);
</script>

<template>
  <section class="card" aria-labelledby="titulo-previsao">
    <div class="page-header">
      <div class="subject-card__info">
        <h1 id="titulo-previsao" class="card__title">Previsão</h1>
        <p v-if="data.plan" class="muted-text subject-page__plan">{{ data.plan.name }}</p>
      </div>
      <RouterLink
        v-if="data.plan"
        :to="`/planos/${planId}/ciclo`"
        class="button button--secondary"
      >
        Disponibilidade e Ciclo
      </RouterLink>
    </div>

    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />

    <template v-if="loaded">
      <template v-if="!data.plan">
        <p role="alert">Este Plano não está mais disponível.</p>
        <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
      </template>
      <p v-else-if="!data.plan.isActive">
        A Previsão mostra o Plano ativo. Torne este Plano ativo para consultá-la.
      </p>
      <p v-else-if="!forecast">Gere o Ciclo para ver a Previsão dos próximos dias.</p>
      
      <template v-else>
        <p v-if="!hasAvailability" class="alert alert--warning plans-feedback">
          Informe Disponibilidade em pelo menos um dia da semana para ver a Previsão.
        </p>
        <p v-else class="card__subtitle">
          Estimativa para os próximos 7 dias, conforme sua Disponibilidade. Se você faltar um dia, o Ciclo
          continua do próximo Bloco pendente.
        </p>

        <div v-if="forecast.blockedMinutes" class="alert alert--warning plans-feedback">
          Nenhum dia comporta um Bloco de {{ forecast.blockedMinutes }} min, então o Ciclo não
          avança nesta Previsão. Aumente a Disponibilidade de algum dia.
        </div>
        <div v-if="forecast.shortDays.length > 0" class="alert alert--warning plans-feedback">
          <div>
            <strong>
              Dias com menos tempo que um Bloco de {{ forecast.referenceMinutes }} min:
            </strong>
            <ul class="model-errors">
              <li v-for="day in forecast.shortDays" :key="day.weekday">
                {{ WEEKDAYS[day.weekday] }} ({{ day.minutes }} min)
              </li>
            </ul>
          </div>
        </div>
        <div
          v-if="data.plan.examDate && forecast.shortfall.length > 0"
          class="alert alert--warning plans-feedback"
        >
          <div>
            <strong>
              Prazo insuficiente até a prova de {{ formatExamDate(data.plan.examDate) }}. Faltam Blocos para
              cobrir os Tópicos pendentes de:
            </strong>
            <ul class="model-errors">
              <li v-for="item in forecast.shortfall" :key="item.subjectId">
                {{ names.get(item.subjectId) }}:
                {{ item.missing === 1 ? 'falta 1 Bloco' : `faltam ${item.missing} Blocos` }}
              </li>
            </ul>
          </div>
        </div>

        <p v-if="hasAvailability && forecast.days.length === 0">Nada previsto para os próximos dias.</p>
        <ol v-else-if="forecast.days.length > 0" class="subject-list">
          <li v-for="day in forecast.days" :key="day.date" class="subject-card forecast-day">
            <h2 class="subject-card__title">
              <time :datetime="day.date" class="forecast-day__date">
                {{ formatForecastDate(day.date) }}
              </time>
              <span v-if="day.date === forecast.today" class="plan-badge">Hoje</span>
            </h2>
            <ul class="forecast-items">
              <li v-for="(item, index) in day.items" :key="index">
                <template v-if="item.kind === 'review'">Revisão: {{ item.review.label }}</template>
                <template v-else-if="item.kind === 'questions'">
                  Período de questões: {{ names.get(item.subjectId) }}
                </template>
                <template v-else>{{ names.get(item.subjectId) }}</template>
                <span class="muted-text"> · {{ item.minutes }} min</span>
              </li>
            </ul>
          </li>
        </ol>
      </template>
    </template>
  </section>
</template>
