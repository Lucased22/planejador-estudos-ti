<script setup lang="ts">
import { useAuthStore } from '@/app/stores/useAuthStore';
import ActivePlanCard from '@/modules/plans/components/ActivePlanCard.vue';
import DueReviewsCard from '@/modules/reviews/components/DueReviewsCard.vue';
import NextBlockCard from '@/modules/scheduling/components/NextBlockCard.vue';
import TimerCard from '@/modules/study-sessions/components/TimerCard.vue';

const authStore = useAuthStore();
</script>

<template>
  <h1 class="card__title">Bem-vindo ao Planejador de Estudos TI</h1>
  <ActivePlanCard>
    <template #before="{ plan }">
      <DueReviewsCard :key="plan.id" :plan-id="plan.id" />
      <TimerCard v-slot="{ start, starting, revision }" :plan-id="plan.id">
        <NextBlockCard
          :key="`${plan.id}-${revision}`"
          :plan-id="plan.id" :starting="starting" @start="start"
        />
      </TimerCard>
    </template>
  </ActivePlanCard>
  <section class="card card--stacked" aria-label="Sua conta">
    <p class="card__subtitle">
      Você entrou como <strong>{{ authStore.user?.email }}</strong>.
    </p>
    <p>
      Fuso horário configurado:
      <strong>{{ authStore.profile?.timezone ?? 'Carregando...' }}</strong>
    </p>
    <div class="actions-row">
      <RouterLink to="/perfil" class="button button--secondary">Configurar perfil e fuso</RouterLink>
    </div>
  </section>
</template>
