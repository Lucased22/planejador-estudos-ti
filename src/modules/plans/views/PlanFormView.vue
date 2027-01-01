<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { getPlanService } from '@/infrastructure/supabase';
import { detectBrowserTimezone } from '@/modules/auth/services/timezone';
import PlanLoadState from '../components/PlanLoadState.vue';
import { errorMessage, usePlans } from '../composables/usePlans';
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
// Reaproveitado em novas tentativas para não criar dois Planos.
const newId = crypto.randomUUID();

const base = ref<Plan | null>(null);
const name = ref('');
const examDate = ref('');
const errors = ref<PlanErrors>({});
const saving = ref(false);
const failure = ref<{ message: string; retryable: boolean } | null>(null);

const isPast = computed(() => {
  const timezone = authStore.profile?.timezone ?? detectBrowserTimezone();
  return isExamDatePast(examDate.value, todayInTimezone(timezone, new Date()));
});
const missing = computed(() => editingId !== null && loaded.value && !base.value);

function fill(plan: Plan) {
  base.value = plan;
  name.value = plan.name;
  examDate.value = plan.examDate ?? '';
  errors.value = {};
}

function findEditing() {
  return plans.value.find((plan) => plan.id === editingId) ?? null;
}

watch(plans, () => {
  if (!editingId || saving.value) return;
  const latest = findEditing();
  const current = base.value;
  const untouched =
    !current || (name.value === current.name && examDate.value === (current.examDate ?? ''));
  if (!latest) {
    base.value = null;
  } else if (untouched) {
    fill(latest);
  }
});

watch(name, () => (errors.value = { ...errors.value, name: undefined }));
watch(examDate, () => (errors.value = { ...errors.value, examDate: undefined }));

async function save() {
  if (saving.value) return;
  failure.value = null;
  const result = validatePlanInput({ name: name.value, examDate: examDate.value });
  if (!result.valid) {
    errors.value = result.errors;
    return;
  }
  errors.value = {};
  saving.value = true;

  try {
    const service = getPlanService();
    if (base.value) {
      await service.update(base.value, result.value);
      await router.push('/planos');
    } else {
      const created = await service.create(newId, result.value);
      // Uma tentativa anterior pode ter gravado antes de o usuário mudar os campos.
      if (created.name !== result.value.name || created.examDate !== result.value.examDate) {
        await service.update(created, result.value);
      }
      await router.push(created.isActive ? '/' : '/planos');
    }
  } catch (err) {
    const message = errorMessage(err, 'Não foi possível salvar o Plano.');
    if (err instanceof PlanConflictError || err instanceof PlanUnavailableError) {
      await reload();
      if (loadError.value) {
        failure.value = { message: 'Não foi possível recarregar o Plano.', retryable: true };
      } else {
        const latest = findEditing();
        if (latest) fill(latest);
        else base.value = null;
        failure.value = { message, retryable: false };
      }
    } else {
      failure.value = { message, retryable: true };
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="card card--narrow" aria-labelledby="titulo-form-plano">
    <h1 id="titulo-form-plano" class="card__title">
      {{ editingId ? 'Editar Plano' : 'Novo Plano' }}
    </h1>

    <PlanLoadState v-if="editingId" :loaded="loaded" :error="loadError" @retry="reload" />

    <template v-if="missing">
      <p role="alert">Este Plano não está mais disponível.</p>
      <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
    </template>

    <template v-else-if="!editingId || base">
      <p v-if="!editingId && activePlan" class="card__subtitle">
        "{{ activePlan.name }}" continuará sendo o Plano ativo. Você pode trocar depois.
      </p>

      <div v-if="failure" class="alert alert--error plans-feedback" role="alert">
        <span>{{ failure.message }}</span>
        <button
          v-if="failure.retryable"
          type="button"
          class="button button--secondary"
          @click="save"
        >
          Tentar novamente
        </button>
      </div>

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
          <p id="ajuda-plano-nome" :class="errors.name ? 'field__error' : 'field__hint'" :role="errors.name ? 'alert' : undefined">
            {{ errors.name ?? `Até ${PLAN_NAME_MAX_LENGTH} caracteres.` }}
          </p>
        </div>

        <div class="field">
          <label for="campo-plano-data" class="field__label">Data da prova (opcional)</label>
          <input
            id="campo-plano-data"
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
            class="button button--secondary plan-clear-date"
            :disabled="saving"
            @click="examDate = ''"
          >
            Remover data
          </button>
        </div>

        <div class="actions-row">
          <button type="submit" class="button button--primary" :disabled="saving">
            {{ saving ? 'Salvando...' : editingId ? 'Salvar Plano' : 'Criar Plano' }}
          </button>
          <RouterLink to="/planos" class="button button--secondary">Cancelar</RouterLink>
        </div>
      </form>
    </template>
  </section>
</template>
