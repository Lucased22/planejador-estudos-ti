<script setup lang="ts">
import { nextTick, ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { detectBrowserTimezone } from '@/modules/auth/services/timezone';
import PlanModelPreview from '../components/PlanModelPreview.vue';
import PlanModelPrompt from '../components/PlanModelPrompt.vue';
import { usePlans } from '../composables/usePlans';
import { builtInPlanModels } from '../models/built-in-plan-models';
import {
  parsePlanModel,
  validatePlanModel,
  type PlanModelValidation,
} from '../services/plan-model-rules';
import { todayInTimezone } from '../services/plan-rules';
import type { PlanModel } from '../types';

// Acima do maior modelo válido (40 × 150 Tópicos de 200 caracteres).
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const { activePlan } = usePlans();

const modelId = typeof route.params.modelId === 'string' ? route.params.modelId : null;
const builtIn = builtInPlanModels.find(({ id }) => id === modelId);

const currentDay = () =>
  todayInTimezone(authStore.profile?.timezone ?? detectBrowserTimezone(), new Date());

const raw = ref('');
const errors = ref<string[]>([]);
const today = ref(currentDay());
const preview = shallowRef<{ planId: string; model: PlanModel } | null>(null);
const jsonInput = ref<HTMLTextAreaElement | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
function show(result: PlanModelValidation) {
  if (!result.valid) {
    errors.value = result.errors;
    return;
  }
  errors.value = [];
  preview.value = { planId: crypto.randomUUID(), model: result.model };
}

if (builtIn) show(validatePlanModel(builtIn.model, today.value));

function validate() {
  today.value = currentDay();
  show(parsePlanModel(raw.value, today.value));
}

async function loadFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  input.value = '';
  if (!file.name.toLowerCase().endsWith('.json')) {
    errors.value = ['Escolha um arquivo com extensão .json.'];
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    errors.value = ['O arquivo é grande demais para um Modelo de plano.'];
    return;
  }
  try {
    raw.value = await file.text();
  } catch {
    errors.value = ['Não foi possível ler o arquivo. Tente novamente.'];
    return;
  }
  validate();
}

async function back() {
  if (builtIn) {
    await router.push('/planos/novo');
    return;
  }
  preview.value = null;
  await nextTick();
  jsonInput.value?.focus();
}
</script>

<template>
  <section class="card" aria-labelledby="titulo-modelo">
    <h1 id="titulo-modelo" class="card__title">
      {{ modelId ? 'Usar Modelo de plano' : 'Importar modelo (JSON)' }}
    </h1>

    <template v-if="modelId && !builtIn">
      <p role="alert">Este Modelo de plano não foi encontrado.</p>
      <RouterLink to="/planos/novo" class="button button--secondary">Voltar</RouterLink>
    </template>

    <PlanModelPreview
      v-if="preview"
      :plan-id="preview.planId"
      :model="preview.model"
      :today="today"
      :active-plan-name="activePlan?.name"
      :is-pre-notice="builtIn?.status === 'pre-edital'"
      :source-url="builtIn?.sourceUrl"
      @back="back"
    />

    <div v-if="!modelId" v-show="!preview">
      <p class="card__subtitle">
        Cria um Plano novo com Disciplinas e Tópicos. Esta tela não restaura uma Exportação, que reúne
        todos os seus dados, inclusive Sessões e Revisões. Para isso, use
        <RouterLink to="/perfil/dados">Restaurar Exportação</RouterLink>.
      </p>
      <PlanModelPrompt />

      <section class="model-section" aria-labelledby="titulo-json">
        <h2 id="titulo-json" class="model-section__title">2. Envie o JSON</h2>
        <form class="form-stack" novalidate @submit.prevent="validate">
          <div class="actions-row">
            <input
              id="campo-arquivo"
              ref="fileInput"
              type="file"
              accept=".json,application/json"
              aria-label="Arquivo .json"
              hidden
              @change="loadFile"
            />
            <button type="button" class="button button--secondary" @click="fileInput?.click()">
              Enviar arquivo .json
            </button>
          </div>
          <div class="field">
            <label for="campo-json" class="field__label">Ou cole o JSON aqui</label>
            <textarea
              id="campo-json"
              ref="jsonInput"
              v-model="raw"
              rows="10"
              class="input model-json"
              spellcheck="false"
              :aria-invalid="errors.length > 0"
              :aria-describedby="errors.length > 0 ? 'erros-modelo' : undefined"
            ></textarea>
          </div>
          <div v-if="errors.length > 0" id="erros-modelo" class="alert alert--error" role="alert">
            <div>
              <strong>Corrija o Modelo de plano antes de continuar:</strong>
              <ul class="model-errors">
                <li v-for="(error, index) in errors" :key="index">{{ error }}</li>
              </ul>
            </div>
          </div>
          <div class="actions-row">
            <button type="submit" class="button button--primary">Ver prévia</button>
            <RouterLink to="/planos/novo" class="button button--secondary">Voltar</RouterLink>
          </div>
        </form>
      </section>
    </div>

    <template v-else-if="builtIn && errors.length > 0">
      <ul class="model-errors" role="alert">
        <li v-for="(error, index) in errors" :key="index">{{ error }}</li>
      </ul>
      <RouterLink to="/planos/novo" class="button button--secondary">Voltar</RouterLink>
    </template>
  </section>
</template>
