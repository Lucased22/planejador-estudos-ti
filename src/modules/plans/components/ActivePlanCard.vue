<script setup lang="ts">
import { usePlans } from '../composables/usePlans';
import ExamDate from './ExamDate.vue';
import LoadState from '@/shared/LoadState.vue';

const { plans, activePlan, loaded, loadError, reload } = usePlans();
</script>

<template>
  <slot v-if="activePlan" name="before" :plan="activePlan" />
  <section class="card card--stacked" aria-labelledby="titulo-plano-ativo">
    <h2 id="titulo-plano-ativo" class="card__title">Plano ativo</h2>
    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />

    <template v-if="loaded">
      <template v-if="activePlan">
        <p class="plan-name">{{ activePlan.name }}</p>
        <p class="muted-text"><ExamDate :date="activePlan.examDate" /></p>
        <div class="actions-row">
          <RouterLink :to="`/planos/${activePlan.id}/disciplinas`" class="button button--primary">
            Disciplinas e Tópicos
          </RouterLink>
          <RouterLink :to="`/planos/${activePlan.id}/ciclo`" class="button button--secondary">
            Disponibilidade e Ciclo
          </RouterLink>
          <RouterLink :to="`/planos/${activePlan.id}/previsao`" class="button button--secondary">
            Previsão
          </RouterLink>
          <RouterLink :to="`/planos/${activePlan.id}/sessoes`" class="button button--secondary">
            Sessões
          </RouterLink>
          <RouterLink :to="`/planos/${activePlan.id}/revisoes`" class="button button--secondary">
            Revisões
          </RouterLink>
          <RouterLink to="/painel" class="button button--secondary">Painel</RouterLink>
          <RouterLink to="/planos" class="button button--secondary">Gerenciar Planos</RouterLink>
        </div>
      </template>
      <template v-else-if="plans.length > 0">
        <p>Você não tem um Plano ativo. Escolha um para continuar.</p>
        <RouterLink to="/planos" class="button button--primary">Escolher Plano ativo</RouterLink>
      </template>
      <template v-else>
        <p>Você não tem Planos em uso. Crie um para começar.</p>
        <div class="actions-row">
          <RouterLink to="/planos/novo" class="button button--primary">Criar Plano</RouterLink>
          <RouterLink to="/planos" class="button button--secondary">Gerenciar Planos</RouterLink>
        </div>
      </template>
    </template>
  </section>
</template>
