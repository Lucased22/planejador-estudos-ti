<script setup lang="ts">
import { ref } from 'vue';
import { getPlanService } from '@/infrastructure/supabase';
import ExamDate from '../components/ExamDate.vue';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import { usePlans } from '../composables/usePlans';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import { PlanUnavailableError } from '../services/plan-service';
import type { Plan } from '../types';

const { plans, loaded, loadError, reload } = usePlans();
const activatingId = ref<string | null>(null);
const failure = ref<SaveFailure | null>(null);
const success = ref<string | null>(null);

async function activate(plan: Plan): Promise<void> {
  if (activatingId.value) return;
  activatingId.value = plan.id;
  failure.value = null;
  success.value = null;
  try {
    await getPlanService().activate(plan.id);
    success.value = `"${plan.name}" agora é o Plano ativo.`;
    await reload();
  } catch (err) {
    const unavailable = err instanceof PlanUnavailableError;
    failure.value = {
      message: errorMessage(err, 'Não foi possível trocar o Plano ativo.'),
      retry: unavailable ? undefined : () => activate(plan),
    };
    if (unavailable && !(await reload())) failure.value = null;
  } finally {
    activatingId.value = null;
  }
}
</script>

<template>
  <section class="card" aria-labelledby="titulo-planos">
    <div class="page-header">
      <h1 id="titulo-planos" class="card__title">Planos</h1>
      <RouterLink to="/planos/novo" class="button button--primary">Novo Plano</RouterLink>
    </div>

    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <LoadState v-else :loaded="loaded" :error="loadError" @retry="reload" />
    <div v-if="success" class="alert alert--success plans-feedback" role="status">
      {{ success }}
    </div>

    <p v-if="loaded && plans.length === 0">Você ainda não tem Planos.</p>
    <ul v-else-if="loaded" class="plan-list">
      <li v-for="plan in plans" :key="plan.id" class="plan-item">
        <div class="plan-item__info">
          <p class="plan-name">
            {{ plan.name }}
            <span v-if="plan.isActive" class="plan-badge">Ativo</span>
          </p>
          <p class="muted-text"><ExamDate :date="plan.examDate" /></p>
        </div>
        <div class="actions-row">
          <RouterLink
            :to="`/planos/${plan.id}/disciplinas`"
            class="button button--secondary"
            :aria-label="`Disciplinas de ${plan.name}`"
          >
            Disciplinas
          </RouterLink>
          <RouterLink
            :to="`/planos/${plan.id}/ciclo`"
            class="button button--secondary"
            :aria-label="`Ciclo de ${plan.name}`"
          >
            Ciclo
          </RouterLink>
          <RouterLink
            :to="`/planos/${plan.id}/sessoes`"
            class="button button--secondary"
            :aria-label="`Sessões de ${plan.name}`"
          >
            Sessões
          </RouterLink>
          <RouterLink
            :to="`/planos/${plan.id}/revisoes`"
            class="button button--secondary"
            :aria-label="`Revisões de ${plan.name}`"
          >
            Revisões
          </RouterLink>
          <button
            v-if="!plan.isActive"
            type="button"
            class="button button--secondary"
            :disabled="activatingId !== null"
            :aria-label="`${activatingId === plan.id ? 'Salvando' : 'Tornar ativo'}: ${plan.name}`"
            @click="activate(plan)"
          >
            {{ activatingId === plan.id ? 'Salvando...' : 'Tornar ativo' }}
          </button>
          <RouterLink
            :to="`/planos/${plan.id}/editar`"
            class="button button--secondary"
            :aria-label="`Editar ${plan.name}`"
          >
            Editar
          </RouterLink>
        </div>
      </li>
    </ul>
  </section>
</template>
