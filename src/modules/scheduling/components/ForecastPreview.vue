<script setup lang="ts">
import { computed } from 'vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { getPlanService, getReviewService } from '@/infrastructure/supabase';
import { detectBrowserTimezone } from '@/modules/auth/services/timezone';
import type { Plan } from '@/modules/plans/types';
import type { Review } from '@/modules/reviews/types';
import { subjectAndTopicNames } from '@/modules/subjects/services/subject-rules';
import type { Subject } from '@/modules/subjects/types';
import LoadState from '@/shared/LoadState.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import { WEEKDAYS } from '../services/cycle-rules';
import { forecastForPlan, formatForecastDate } from '../services/forecast';
import type { Schedule } from '../types';

const props = defineProps<{ planId: string; schedule: Schedule; subjects: Subject[] }>();
const authStore = useAuthStore();

const { data, loaded, loadError, reload } = useRemoteData<{ plan?: Plan; reviews: Review[] }>(
  async () => {
    const [plans, reviews] = await Promise.all([
      getPlanService().list(),
      getReviewService().listPending(props.planId),
    ]);
    return { plan: plans.find((plan) => plan.id === props.planId), reviews };
  },
  { reviews: [] },
  'Não foi possível carregar a nova Previsão.',
);

const names = computed(() => subjectAndTopicNames(props.subjects));
const forecast = computed(() => {
  const { plan, reviews } = data.value;
  if (!plan?.isActive) return null;
  return forecastForPlan(
    props.schedule,
    props.subjects,
    plan.examDate,
    new Date(),
    authStore.profile?.timezone ?? detectBrowserTimezone(),
    reviews.map((review) => ({
      id: review.id,
      dueDate: review.dueDate,
      label: `${names.value.get(review.topicId)} (${names.value.get(review.subjectId)})`,
    })),
  );
});
</script>

<template>
  <LoadState
    :loaded="loaded"
    :error="loadError"
    loading-text="Calculando a nova Previsão..."
    @retry="reload"
  />
  <p v-if="loaded && !forecast" class="muted-text">
    A Previsão só está disponível para o Plano ativo.
  </p>
  <template v-if="forecast">
    <p v-if="forecast.shortDays.length > 0" class="field__warning">
      Dias com menos tempo que um Bloco de {{ forecast.referenceMinutes }} min:
      {{ forecast.shortDays.map((day) => `${WEEKDAYS[day.weekday]} (${day.minutes} min)`).join(', ') }}.
    </p>
    <p v-if="forecast.blockedMinutes" class="field__warning">
      Nenhum dia comporta um Bloco de {{ forecast.blockedMinutes }} min, então o Ciclo não avança
      nesta Previsão.
    </p>
    <p v-if="forecast.shortfall.length > 0" class="field__warning">
      Prazo insuficiente até a prova. Faltam Blocos para:
      {{ forecast.shortfall.map((item) => `${names.get(item.subjectId)} (${item.missing})`).join(', ') }}.
    </p>
    <p v-if="forecast.days.length === 0" class="muted-text">Nada previsto para os próximos dias.</p>
    <ol v-else class="topic-list cycle-order">
      <li v-for="day in forecast.days" :key="day.date">
        <strong><time :datetime="day.date">{{ formatForecastDate(day.date) }}</time></strong>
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
