<script setup lang="ts">
import ActivePlanCard from '@/modules/plans/components/ActivePlanCard.vue';
import DueReviewsCard from '@/modules/reviews/components/DueReviewsCard.vue';
import NextBlockCard from '@/modules/scheduling/components/NextBlockCard.vue';
import TimerCard from '@/modules/study-sessions/components/TimerCard.vue';
import PageHeader from '@/shared/PageHeader.vue';
</script>

<template>
  <PageHeader title-id="titulo-inicio" title="Início" subtitle="O que estudar agora." />
  <ActivePlanCard>
    <template #before="{ plan }">
      <div class="home-grid">
        <TimerCard v-slot="{ start, starting, revision }" :plan-id="plan.id">
          <NextBlockCard
            :key="`${plan.id}-${revision}`"
            :plan-id="plan.id"
            :starting="starting"
            @start="start"
          />
        </TimerCard>
        <DueReviewsCard :key="plan.id" :plan-id="plan.id" />
      </div>
    </template>
  </ActivePlanCard>
</template>

<style scoped>
.home-grid {
  display: grid;
  gap: var(--space-4);
  align-items: start;
  grid-template-columns: minmax(0, 1fr);
}

.home-grid > * {
  min-width: 0;
}

@media (min-width: 1100px) {
  .home-grid:has(> :nth-child(2)) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
}
</style>
