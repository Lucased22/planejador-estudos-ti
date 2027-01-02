<script setup lang="ts">
import { computed, ref } from 'vue';
import { getReviewService, getSubjectService } from '@/infrastructure/supabase';
import { useToday } from '@/modules/auth/composables/useCurrentDay';
import type { Subject } from '@/modules/subjects/types';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import { groupReviews } from '../services/review-rules';
import type { Review } from '../types';
import ReviewList from './ReviewList.vue';

const props = defineProps<{ planId: string }>();

const { data, loadError, reload } = useRemoteData<{ reviews: Review[]; subjects: Subject[] }>(
  async () => {
    const reviews = await getReviewService().listPending(props.planId);
    const subjects = reviews.length > 0 ? await getSubjectService().listByPlan(props.planId) : [];
    return { reviews, subjects };
  },
  { reviews: [], subjects: [] },
  'Não foi possível carregar as Revisões.',
);

const today = useToday();
// Mantém o cartão depois de uma ação, para o aviso continuar visível.
const acted = ref(false);
const reloadAfterAction = () => {
  acted.value = true;
  return reload();
};
const groups = computed(() => {
  const { overdue, today: due } = groupReviews(data.value.reviews, today.value);
  return [
    { key: 'vencidas', title: 'Vencidas', reviews: overdue },
    { key: 'hoje', title: 'Para hoje', reviews: due },
  ];
});
const hasDue = computed(() => groups.value.some((group) => group.reviews.length > 0));
</script>

<template>
  <div v-if="loadError || hasDue || acted">
    <ErrorAlert v-if="loadError" :message="loadError" :retry="reload" />
    <section v-if="hasDue || acted" class="card" aria-labelledby="titulo-revisoes-dia">
      <h2 id="titulo-revisoes-dia" class="card__title">Revisões</h2>
      <ReviewList
        :plan-id="planId"
        :groups="groups"
        :subjects="data.subjects"
        :today="today"
        :reload="reloadAfterAction"
        from-home
      />
      <p v-if="!hasDue">Nenhuma Revisão pendente para hoje.</p>
      <RouterLink :to="`/planos/${planId}/revisoes`" class="button button--ghost button--sm">
        Ver todas as Revisões
      </RouterLink>
    </section>
  </div>
</template>
