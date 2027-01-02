<script setup lang="ts">
import EmptyState from '@/shared/EmptyState.vue';
import PageHeader from '@/shared/PageHeader.vue';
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
import { WEEKDAYS, formatMinutes, weeklyMinutes } from '../services/cycle-rules';
import { forecastForPlan, formatForecastDate } from '../services/forecast';
import type { Schedule } from '../types';
import ForecastItems from '../components/ForecastItems.vue';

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
  <section aria-labelledby="titulo-previsao">
    <PageHeader title-id="titulo-previsao" title="Previsão" :subtitle="data.plan?.name">
      <RouterLink
        v-if="data.plan"
        :to="`/planos/${planId}/ciclo`"
        class="button button--secondary"
      >
        Disponibilidade e Ciclo
      </RouterLink>
    </PageHeader>

    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />

    <template v-if="loaded">
      <EmptyState v-if="!data.plan" alert message="Este Plano não está mais disponível.">
        <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
      </EmptyState>
      <EmptyState v-else-if="!data.plan.isActive" icon="calendar" message="A Previsão mostra o Plano ativo. Torne este Plano ativo para consultá-la.">
        <RouterLink to="/planos" class="button button--primary">Ir para Planos</RouterLink>
      </EmptyState>
      <EmptyState v-else-if="!forecast" icon="calendar" message="Gere o Ciclo para ver a Previsão dos próximos dias.">
        <RouterLink :to="`/planos/${planId}/ciclo`" class="button button--primary">Gerar Ciclo</RouterLink>
      </EmptyState>
      
      <template v-else>
        <p v-if="!hasAvailability" class="alert alert--warning feedback">
          Informe Disponibilidade em pelo menos um dia da semana para ver a Previsão.
        </p>
        <p v-else class="card__subtitle">
          Tempo planejado para os próximos 7 dias, conforme sua Disponibilidade. Se você faltar um dia, o Ciclo
          continua do próximo Bloco pendente.
        </p>

        <div v-if="forecast.blockedMinutes" class="alert alert--warning feedback">
          Nenhum dia comporta um Bloco de {{ forecast.blockedMinutes }} min, então o Ciclo não
          avança nesta Previsão. Aumente a Disponibilidade de algum dia.
        </div>
        <div v-if="forecast.shortDays.length > 0" class="alert alert--warning feedback">
          <div>
            <strong>
              Dias com menos tempo que um Bloco de {{ forecast.referenceMinutes }} min:
            </strong>
            <ul class="alert-list">
              <li v-for="day in forecast.shortDays" :key="day.weekday">
                {{ WEEKDAYS[day.weekday] }} ({{ day.minutes }} min)
              </li>
            </ul>
          </div>
        </div>
        <div
          v-if="data.plan.examDate && forecast.shortfall.length > 0"
          class="alert alert--warning feedback"
        >
          <div>
            <strong>
              Prazo insuficiente até a prova de {{ formatExamDate(data.plan.examDate) }}. Faltam Blocos para
              cobrir os Tópicos pendentes de:
            </strong>
            <ul class="alert-list">
              <li v-for="item in forecast.shortfall" :key="item.subjectId">
                {{ names.get(item.subjectId) }}:
                {{ item.missing === 1 ? 'falta 1 Bloco' : `faltam ${item.missing} Blocos` }}
              </li>
            </ul>
          </div>
        </div>

        <EmptyState v-if="hasAvailability && forecast.days.length === 0" icon="calendar" message="Nada previsto para os próximos dias." />
        <ol v-else-if="forecast.days.length > 0" class="list stack agenda">
          <li
            v-for="day in forecast.days"
            :key="day.date"
            class="card agenda__day"
            :class="{ 'card--highlight': day.date === forecast.today }"
          >
            <div>
              <h2 class="agenda__date">
                <time :datetime="day.date">{{ formatForecastDate(day.date) }}</time>
                <span v-if="day.date === forecast.today" class="badge badge--primary">Hoje</span>
              </h2>
              <p class="muted-text small-text numeric">
                Planejado: {{ formatMinutes(day.items.reduce((sum, item) => sum + item.minutes, 0)) }}
              </p>
            </div>
            <ForecastItems :items="day.items" :names="names" />
          </li>
        </ol>
      </template>
    </template>
  </section>
</template>

<style scoped>
.agenda__day {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4);
}

.agenda__date {
  margin: 0;
  font-size: var(--text-base);
}

.agenda__date time {
  display: inline-block;
}

.agenda__date time::first-letter {
  text-transform: uppercase;
}

.agenda__day p {
  margin: var(--space-1) 0 0;
}

@media (min-width: 720px) {
  .agenda__day {
    grid-template-columns: 13rem minmax(0, 1fr);
    gap: var(--space-5);
  }
}
</style>
