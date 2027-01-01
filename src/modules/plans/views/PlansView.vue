<script setup lang="ts">
import { ref } from 'vue';
import { getPlanService } from '@/infrastructure/supabase';
import ExamDate from '../components/ExamDate.vue';
import PlanLoadState from '../components/PlanLoadState.vue';
import { errorMessage, usePlans } from '../composables/usePlans';
import { PlanUnavailableError } from '../services/plan-service';
import type { Plan } from '../types';

const { plans, loaded, loadError, reload } = usePlans();
const activatingId = ref<string | null>(null);
const failure = ref<{ plan: Plan; message: string; retryable: boolean } | null>(null);
const success = ref<string | null>(null);

async function activate(plan: Plan) {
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
      plan,
      message: errorMessage(err, 'Não foi possível trocar o Plano ativo.'),
      retryable: !unavailable,
    };
    if (unavailable) await reload();
  } finally {
    activatingId.value = null;
  }
}
</script>

<template>
  <section class="card" aria-labelledby="titulo-planos">
    <div class="plans-header">
      <h1 id="titulo-planos" class="card__title">Planos</h1>
      <RouterLink to="/planos/novo" class="button button--primary">Novo Plano</RouterLink>
    </div>

    <PlanLoadState :loaded="loaded" :error="loadError" @retry="reload" />
    <div v-if="failure" class="alert alert--error plans-feedback" role="alert">
      <span>{{ failure.message }}</span>
      <button
        v-if="failure.retryable"
        type="button"
        class="button button--secondary"
        @click="activate(failure.plan)"
      >
        Tentar novamente
      </button>
    </div>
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
          <button
            v-if="!plan.isActive"
            type="button"
            class="button button--secondary"
            :disabled="activatingId !== null"
            :aria-label="`Tornar ativo: ${plan.name}`"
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
