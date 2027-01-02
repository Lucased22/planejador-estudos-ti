<script setup lang="ts">
import EmptyState from '@/shared/EmptyState.vue';
import PageHeader from '@/shared/PageHeader.vue';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { getPlanService } from '@/infrastructure/supabase';
import { detectBrowserTimezone } from '@/modules/auth/services/timezone';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import { usePlans } from '../composables/usePlans';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import {
  PLAN_NAME_MAX_LENGTH,
  isExamDatePast,
  todayInTimezone,
  validatePlanInput,
  type PlanErrors,
} from '../services/plan-rules';
import { PlanConflictError, PlanUnavailableError } from '../services/plan-service';
import type { Plan } from '../types';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const { plans, activePlan, loaded, loadError, reload } = usePlans();

const editingId = typeof route.params.id === 'string' ? route.params.id : null;
// Na criação, o mesmo id é reaproveitado em novas tentativas para não duplicar o Plano.
const planId = editingId ?? crypto.randomUUID();

const editedPlan = ref<Plan | null>(null);
const missing = ref(false);
const name = ref('');
const examDate = ref('');
const dateInput = ref<HTMLInputElement | null>(null);
const errors = ref<PlanErrors>({});
const saving = ref(false);
const failure = ref<SaveFailure | null>(null);
const now = ref(new Date());

const isPast = computed(() => {
  const timezone = authStore.profile?.timezone ?? detectBrowserTimezone();
  return isExamDatePast(examDate.value, todayInTimezone(timezone, now.value));
});

function fill(plan: Plan) {
  editedPlan.value = plan;
  name.value = plan.name;
  examDate.value = plan.examDate ?? '';
  errors.value = {};
}

watch(plans, (latestPlans) => {
  now.value = new Date();
  if (!editingId || saving.value || failure.value) return;
  const latest = latestPlans.find((plan) => plan.id === planId);
  const current = editedPlan.value;
  if (!latest) {
    missing.value = true;
  } else if (
    !current ||
    (name.value === current.name && examDate.value === (current.examDate ?? ''))
  ) {
    fill(latest);
  }
});

watch(name, () => (errors.value = { ...errors.value, name: undefined }));
watch(examDate, () => (errors.value = { ...errors.value, examDate: undefined }));

async function recover(message: string): Promise<void> {
  saving.value = true;
  const latestPlans = await reload();
  saving.value = false;
  if (!latestPlans) {
    failure.value = {
      message: 'Não foi possível recarregar o Plano alterado em outro dispositivo.',
      retry: () => recover(message),
    };
    return;
  }
  const latest = latestPlans.find((plan) => plan.id === planId);
  if (!latest) {
    missing.value = true;
    failure.value = null;
    return;
  }
  fill(latest);
  failure.value = { message };
}

async function save(): Promise<void> {
  if (saving.value) return;
  failure.value = null;
  const result = validatePlanInput({ name: name.value, examDate: examDate.value });
  const found: PlanErrors = result.valid ? {} : { ...result.errors };
  if (dateInput.value?.validity.badInput) {
    found.examDate = 'Informe uma data da prova válida.';
  }
  errors.value = found;
  if (!result.valid || found.examDate) return;
  saving.value = true;

  try {
    const service = getPlanService();
    if (editedPlan.value) {
      await service.update(editedPlan.value, result.value);
      await router.push('/planos');
    } else {
      const created = await service.create(planId, result.value);
      await router.push(created.isActive ? '/' : '/planos');
    }
  } catch (err) {
    const message = errorMessage(err, 'Não foi possível salvar o Plano.');
    if (err instanceof PlanConflictError || err instanceof PlanUnavailableError) {
      await recover(message);
    } else {
      failure.value = { message, retry: save };
    }
  } finally {
    saving.value = false;
  }
}

const awaitingRecovery = computed(() => Boolean(failure.value?.retry && failure.value.retry !== save));
</script>

<template>
  <section class="page--narrow" aria-labelledby="titulo-form-plano">
    <PageHeader
      title-id="titulo-form-plano"
      :title="editedPlan || editingId ? 'Editar Plano' : 'Novo Plano'"
    />

    <EmptyState v-if="missing" alert message="Este Plano não está mais disponível.">
      <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
    </EmptyState>

    <LoadState
      v-else-if="editingId && !editedPlan"
      :loaded="loaded"
      :error="loadError"
      @retry="reload"
    />

    <div v-else class="card">
      <p v-if="!editedPlan && activePlan" class="card__subtitle">
        "{{ activePlan.name }}" continuará sendo o Plano ativo. Você pode trocar depois.
      </p>

      <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />

      <form class="form-stack" novalidate @submit.prevent="save">
        <div class="field">
          <label for="campo-plano-nome" class="field__label">Nome do Plano</label>
          <input
            id="campo-plano-nome"
            v-model="name"
            type="text"
            class="input"
            required
            autocomplete="off"
            :disabled="saving"
            :aria-invalid="Boolean(errors.name)"
            aria-describedby="ajuda-plano-nome"
          />
          <p
            id="ajuda-plano-nome"
            :class="errors.name ? 'field__error' : 'field__hint'"
            :role="errors.name ? 'alert' : undefined"
          >
            {{ errors.name ?? `Até ${PLAN_NAME_MAX_LENGTH} caracteres.` }}
          </p>
        </div>

        <div class="field">
          <label for="campo-plano-data" class="field__label">Data da prova (opcional)</label>
          <input
            id="campo-plano-data"
            ref="dateInput"
            v-model="examDate"
            type="date"
            max="9999-12-31"
            class="input"
            :disabled="saving"
            :aria-invalid="Boolean(errors.examDate)"
            aria-describedby="ajuda-plano-data"
          />
          <p id="ajuda-plano-data" class="field__hint" aria-live="polite">
            <span v-if="errors.examDate" class="field__error">{{ errors.examDate }}</span>
            <span v-else-if="isPast" class="field__warning">
              Esta data já passou. Você ainda pode salvar o Plano.
            </span>
          </p>
          <button
            v-if="examDate"
            type="button"
            class="button button--ghost button--sm align-start"
            :disabled="saving"
            @click="examDate = ''"
          >
            Remover data
          </button>
        </div>

        <div class="actions-row">
          <button
            type="submit"
            class="button button--primary"
            :disabled="saving || awaitingRecovery"
          >
            {{ saving ? 'Salvando...' : editedPlan ? 'Salvar Plano' : 'Criar Plano' }}
          </button>
          <RouterLink
            :to="editingId ? '/planos' : '/planos/novo'"
            class="button button--secondary"
          >
            Cancelar
          </RouterLink>
        </div>
      </form>
    </div>
  </section>
</template>
