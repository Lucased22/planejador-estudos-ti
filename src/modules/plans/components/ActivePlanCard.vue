<script setup lang="ts">
import EmptyState from '@/shared/EmptyState.vue';
import { usePlans } from '../composables/usePlans';
import ExamDate from './ExamDate.vue';
import LoadState from '@/shared/LoadState.vue';

const { plans, activePlan, loaded, loadError, reload } = usePlans();
</script>

<template>
  <slot v-if="activePlan" name="before" :plan="activePlan" />
  <section
    class="card"
    :class="{ 'card--stacked': activePlan }"
    aria-labelledby="titulo-plano-ativo"
  >
    <div v-if="activePlan" class="split">
      <div class="split__main">
        <h2 id="titulo-plano-ativo" class="eyebrow">Plano ativo</h2>
        <p class="item-title">{{ activePlan.name }}</p>
        <p class="muted-text small-text"><ExamDate :date="activePlan.examDate" /></p>
      </div>
      <div class="actions-row">
        <RouterLink
          :to="`/planos/${activePlan.id}/previsao`"
          class="button button--secondary button--sm"
        >
          Previsão
        </RouterLink>
        <RouterLink
          :to="`/planos/${activePlan.id}/revisoes`"
          class="button button--secondary button--sm"
        >
          Revisões
        </RouterLink>
        <RouterLink to="/planos" class="button button--ghost button--sm">
          Gerenciar Planos
        </RouterLink>
      </div>
    </div>
    <h2 v-else id="titulo-plano-ativo" class="card__title">Plano ativo</h2>
    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />

    <template v-if="loaded && !activePlan">
      <EmptyState
        v-if="plans.length > 0"
        icon="layers"
        message="Você não tem um Plano ativo. Escolha um para continuar."
      >
        <RouterLink to="/planos" class="button button--primary">Escolher Plano ativo</RouterLink>
      </EmptyState>
      <EmptyState v-else icon="layers" message="Você não tem Planos em uso. Crie um para começar.">
        <RouterLink to="/planos/novo" class="button button--primary">Criar Plano</RouterLink>
        <RouterLink to="/planos" class="button button--secondary">Gerenciar Planos</RouterLink>
      </EmptyState>
    </template>
  </section>
</template>

<style scoped>
.split__main p {
  margin: 0;
}

.split + :deep(.alert) {
  margin: var(--space-3) 0 0;
}
</style>
