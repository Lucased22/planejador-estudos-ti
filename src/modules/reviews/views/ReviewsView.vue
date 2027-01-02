<script setup lang="ts">
import EmptyState from '@/shared/EmptyState.vue';
import PageHeader from '@/shared/PageHeader.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { getPlanService, getReviewService, getSubjectService } from '@/infrastructure/supabase';
import { useToday } from '@/modules/auth/composables/useCurrentDay';
import type { Subject } from '@/modules/subjects/types';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import { useReviewSaver } from '../composables/useReviewSaver';
import ReviewList from '../components/ReviewList.vue';
import {
  DEFAULT_INTERVALS,
  MAX_INTERVALS,
  MAX_INTERVAL_DAYS,
  groupReviews,
  parseIntervals,
} from '../services/review-rules';
import type { Review, ReviewSettings } from '../types';

const planId = String(useRoute().params.id);
const today = useToday();

interface PageData {
  planName: string | null;
  subjects: Subject[];
  reviews: Review[];
  settings: ReviewSettings;
}
const empty: PageData = {
  planName: null,
  subjects: [],
  reviews: [],
  settings: { intervals: DEFAULT_INTERVALS, version: null },
};

const { data, loaded, loadError, reload } = useRemoteData<PageData>(
  async () => {
    const plan = (await getPlanService().list()).find((item) => item.id === planId);
    if (!plan) return empty;
    const [subjects, reviews, settings] = await Promise.all([
      getSubjectService().listByPlan(planId),
      getReviewService().listPending(planId),
      getReviewService().loadSettings(planId),
    ]);
    return { planName: plan.name, subjects, reviews, settings };
  },
  empty,
  'Não foi possível carregar as Revisões.',
);

const groups = computed(() => {
  const result = groupReviews(data.value.reviews, today.value);
  return [
    { key: 'vencidas', title: 'Vencidas', reviews: result.overdue },
    { key: 'hoje', title: 'Para hoje', reviews: result.today },
    { key: 'futuras', title: 'Futuras', reviews: result.upcoming },
  ];
});

const format = (settings: ReviewSettings) => settings.intervals.join(', ');
let base = empty.settings;
const text = ref(format(base));
const textError = ref('');
const { saving, failure, success, save, clear } = useReviewSaver(reload, (fresh) => {
  if (fresh) reset(fresh.settings);
});

function reset(settings: ReviewSettings) {
  base = settings;
  text.value = format(settings);
  textError.value = '';
}

watch(
  () => data.value.settings,
  (settings) => {
    // Preserva o que está sendo digitado; a versão lida detecta o conflito ao salvar.
    if (text.value === format(base)) reset(settings);
  },
);

function submit() {
  if (saving.value) return;
  clear();
  const result = parseIntervals(text.value);
  textError.value = result.ok ? '' : result.error;
  if (!result.ok) return;
  const { version } = base;
  void save(
    () => getReviewService().saveSettings(planId, result.intervals, version),
    'Intervalos salvos.',
  );
}
</script>

<template>
  <section aria-labelledby="titulo-revisoes">
    <PageHeader title-id="titulo-revisoes" title="Revisões" :subtitle="data.planName" />

    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />

    <template v-if="loaded">
      <EmptyState v-if="!data.planName" alert message="Este Plano não está mais disponível.">
        <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
      </EmptyState>
      <div v-else class="grid grid--main">
        <div>
          <ReviewList
            :plan-id="planId"
            :groups="groups"
            :subjects="data.subjects"
            :today="today"
            :reload="reload"
          />
          <EmptyState v-if="data.reviews.length === 0" icon="review" message="Nenhuma Revisão pendente. Conclua um Tópico para agendar Revisões." />
        </div>

        <section class="card" aria-labelledby="titulo-intervalos">
          <h2 id="titulo-intervalos" class="card__title">Intervalos</h2>
          <form class="form-stack" novalidate @submit.prevent="submit">
            <div class="field">
              <label for="intervalos" class="field__label">Dias após concluir o Tópico</label>
              <input
                id="intervalos"
                v-model="text"
                type="text"
                class="input"
                :readonly="saving"
                :aria-invalid="Boolean(textError)"
                :aria-describedby="textError ? 'intervalos-erro intervalos-dica' : 'intervalos-dica'"
              />
              <p v-if="textError" id="intervalos-erro" class="field__error" role="alert">
                {{ textError }}
              </p>
              <p id="intervalos-dica" class="field__hint">
                Até {{ MAX_INTERVALS }} intervalos de 1 a {{ MAX_INTERVAL_DAYS }} dias, separados
                por vírgula. Valem para os Tópicos concluídos daqui em diante. A duração fica em
                <RouterLink :to="`/planos/${planId}/ciclo`">Disponibilidade e Ciclo</RouterLink>.
              </p>
            </div>
            <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
            <div v-if="saving || success">
              <SaveFeedback :saving="saving" :success="success" />
            </div>
            <div class="actions-row">
              <button type="submit" class="button button--primary" :aria-disabled="saving">
                Salvar intervalos
              </button>
            </div>
          </form>
        </section>
      </div>
    </template>
  </section>
</template>

<style scoped>
.form-stack :deep(.feedback) {
  margin: 0;
}
</style>
