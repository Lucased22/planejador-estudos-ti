<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { getPlanService, getSchedulingService, getSubjectService } from '@/infrastructure/supabase';
import type { Subject } from '@/modules/subjects/types';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import { errorMessage, useRemoteData, type SaveFailure } from '@/shared/useRemoteData';
import BlockOrderList from '../components/BlockOrderList.vue';
import CycleRoundList from '../components/CycleRoundList.vue';
import ForecastPreview from '../components/ForecastPreview.vue';
import { useBlockOrder } from '../composables/useBlockOrder';
import { ROUND_BLOCKED, isRoundFinished } from '../services/block-rules';
import {
  BLOCK_LIMITS,
  DAY_LIMITS,
  NO_AVAILABILITY,
  NO_SUBJECTS,
  sameAvailability,
  REVIEW_LIMITS,
  WEEKDAYS,
  defaultAvailability,
  formatMinutes,
  generateRound,
  toCycleSubjects,
  validateAvailability,
  weeklyMinutes,
  type AvailabilityErrors,
} from '../services/cycle-rules';
import {
  ScheduleConflictError,
  ScheduleUnavailableError,
  ScheduleValidationError,
} from '../services/scheduling-service';
import type { AvailabilityInput, Schedule } from '../types';

const planId = String(useRoute().params.id);

interface PageData extends Schedule {
  planName: string | null;
  isActive?: boolean;
  subjects: Subject[];
}

const empty: PageData = { planName: null, subjects: [], availability: null, round: null };

const { data, loaded, loadError, reload } = useRemoteData<PageData>(
  async () => {
    const plan = (await getPlanService().list()).find((item) => item.id === planId);
    if (!plan) return empty;
    const [subjects, schedule] = await Promise.all([
      getSubjectService().listByPlan(planId),
      getSchedulingService().loadCurrent(planId),
    ]);
    return { planName: plan.name, isActive: plan.isActive, subjects, ...schedule };
  },
  empty,
  'Não foi possível carregar a Disponibilidade e o Ciclo.',
);

const order = useBlockOrder(() => planId, reload);

type Field = number | '';
const form = reactive<{ minutes: Field[]; blockMinutes: Field; reviewMinutes: Field }>(
  defaultAvailability(),
);
let base: AvailabilityInput = defaultAvailability();
let baseVersion: number | null = null;

const errors = ref<AvailabilityErrors>({});
const cycleError = ref<string | null>(null);
const saving = ref(false);
const failure = ref<SaveFailure | null>(null);
const success = ref<string | null>(null);
const roundHeading = ref<HTMLElement | null>(null);

const durations = [
  { key: 'blockMinutes', label: 'Duração do Bloco (min)', limits: BLOCK_LIMITS, hint: 'Sugerido: 50.' },
  { key: 'reviewMinutes', label: 'Duração da Revisão (min)', limits: REVIEW_LIMITS, hint: 'Sugerido: 30.' },
] as const;

const toNumber = (value: Field) => (value === '' ? Number.NaN : value);
const current = (): AvailabilityInput => ({
  minutes: form.minutes.map((value) => (value === '' ? 0 : value)),
  blockMinutes: toNumber(form.blockMinutes),
  reviewMinutes: toNumber(form.reviewMinutes),
});

function fill() {
  const saved = data.value.availability;
  base = saved
    ? { minutes: [...saved.minutes], blockMinutes: saved.blockMinutes, reviewMinutes: saved.reviewMinutes }
    : defaultAvailability();
  baseVersion = saved?.version ?? null;
  Object.assign(form, { ...base, minutes: [...base.minutes] });
  errors.value = {};
  cycleError.value = null;
}

watch(data, () => {
  if (!saving.value && sameAvailability(current(), base)) fill();
});

const cycleSubjects = computed(() => toCycleSubjects(data.value.subjects));
const validation = computed(() => validateAvailability(current()));
const weekTotal = computed(() =>
  weeklyMinutes(form.minutes.map((value) => (typeof value === 'number' && value > 0 ? value : 0))),
);
const proposal = computed(() =>
  validation.value.valid
    ? generateRound(cycleSubjects.value, validation.value.value.minutes, validation.value.value.blockMinutes)
    : null,
);
const changedSchedule = computed<Schedule | null>(() => {
  const { availability, round } = data.value;
  const result = validation.value;
  if (!availability || !round || !result.valid || sameAvailability(result.value, availability)) {
    return null;
  }
  return { availability: { ...result.value, version: availability.version }, round };
});
const exceedsWeek = computed(() => {
  const blocks = proposal.value?.ok ? proposal.value.blocks : [];
  return blocks.reduce((sum, block) => sum + block.minutes, 0) > weekTotal.value;
});

async function recover(message: string): Promise<void> {
  saving.value = true;
  const reloaded = await reload();
  saving.value = false;
  if (reloaded) {
    fill();
    failure.value = { message };
  } else {
    failure.value = {
      message: 'Os dados mudaram em outro dispositivo e não foi possível recarregá-los.',
      retry: () => recover(message),
    };
  }
}

async function run(input: AvailabilityInput, generate: boolean): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  failure.value = null;
  success.value = null;
  try {
    const service = getSchedulingService();
    if (generate) await service.generateCycle(planId, input, baseVersion);
    else await service.saveAvailability(planId, input, baseVersion);
    success.value = generate
      ? 'Ciclo gerado.'
      : data.value.round && data.value.isActive
        ? 'Disponibilidade salva e Previsão recalculada.'
        : 'Disponibilidade salva.';
    if (await reload()) fill();
    else Object.assign(base, input);
  } catch (err) {
    const message = errorMessage(err, 'Não foi possível salvar.');
    if (err instanceof ScheduleConflictError || err instanceof ScheduleUnavailableError) {
      await recover(message);
    } else if (err instanceof ScheduleValidationError) {
      cycleError.value = message;
      await reload();
    } else {
      failure.value = { message, retry: () => run(input, generate) };
    }
  } finally {
    saving.value = false;
  }
  if (generate && success.value) {
    await nextTick();
    roundHeading.value?.focus();
  }
}

function submit(generate: boolean) {
  cycleError.value = null;
  success.value = null;
  const result = validation.value;
  errors.value = result.valid ? {} : result.errors;
  if (!result.valid) return;
  if (generate && proposal.value && !proposal.value.ok) {
    cycleError.value = proposal.value.error;
    return;
  }
  void run(result.value, generate);
}
</script>

<template>
  <section class="card" aria-labelledby="titulo-ciclo">
    <div class="page-header">
      <div class="subject-card__info">
        <h1 id="titulo-ciclo" class="card__title">Disponibilidade e Ciclo</h1>
        <p v-if="data.planName" class="muted-text subject-page__plan">{{ data.planName }}</p>
      </div>
      <div v-if="data.planName" class="actions-row">
        <RouterLink :to="`/planos/${planId}/disciplinas`" class="button button--secondary">
          Disciplinas
        </RouterLink>
        <RouterLink
          v-if="data.round && data.isActive"
          :to="`/planos/${planId}/previsao`"
          class="button button--secondary"
        >
          Previsão
        </RouterLink>
      </div>
    </div>

    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />

    <template v-if="loaded">
      <template v-if="!data.planName">
        <p role="alert">Este Plano não está mais disponível.</p>
        <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
      </template>

      <template v-else>
        <p v-if="cycleSubjects.length === 0" class="alert alert--warning plans-feedback">
          {{ NO_SUBJECTS }}
        </p>

        <form
          class="form-stack"
          novalidate
          @submit.prevent="submit(!data.round)"
          @input="success = null; cycleError = null"
        >
          <fieldset class="scale" :disabled="saving">
            <legend class="model-section__title">Minutos por dia</legend>
            <div class="cycle-grid">
              <div v-for="(day, index) in WEEKDAYS" :key="day" class="field">
                <label :for="`dia-${index}`" class="field__label">{{ day }}</label>
                <input
                  :id="`dia-${index}`"
                  v-model="form.minutes[index]"
                  type="number"
                  inputmode="numeric"
                  class="input"
                  :min="DAY_LIMITS.min"
                  :max="DAY_LIMITS.max"
                  :aria-invalid="Boolean(errors.days?.[index])"
                  :aria-describedby="errors.days?.[index] ? `dia-${index}-erro` : undefined"
                />
                <p
                  v-if="errors.days?.[index]"
                  :id="`dia-${index}-erro`"
                  class="field__error"
                  role="alert"
                >
                  {{ errors.days[index] }}
                </p>
              </div>
            </div>
            <p class="muted-text cycle-total">Total na semana: {{ formatMinutes(weekTotal) }}</p>
          </fieldset>

          <div class="cycle-grid cycle-grid--wide">
            <div v-for="item in durations" :key="item.key" class="field">
              <label :for="item.key" class="field__label">{{ item.label }}</label>
              <input
                :id="item.key"
                v-model="form[item.key]"
                type="number"
                inputmode="numeric"
                class="input"
                :min="item.limits.min"
                :max="item.limits.max"
                :disabled="saving"
                :aria-invalid="Boolean(errors[item.key])"
                :aria-describedby="`${item.key}-ajuda`"
              />
              <p
                :id="`${item.key}-ajuda`"
                :class="errors[item.key] ? 'field__error' : 'field__hint'"
                :role="errors[item.key] ? 'alert' : undefined"
              >
                {{ errors[item.key] ?? `De ${item.limits.min} a ${item.limits.max}. ${item.hint}` }}
              </p>
            </div>
          </div>

          <template v-if="data.round">
            <p v-if="!isRoundFinished(data.round)" class="field__hint">
              Mudar a Disponibilidade recalcula a Previsão. Os Blocos da Volta atual continuam os
              mesmos, e o novo tamanho vale a partir da próxima Volta.
            </p>
            <section v-if="changedSchedule" aria-labelledby="titulo-nova-previsao">
              <h2 id="titulo-nova-previsao" class="model-section__title">
                {{ data.isActive ? 'Nova Previsão' : 'Efeito da mudança' }}
              </h2>
              <p v-if="proposal?.ok" class="muted-text">
                A próxima Volta terá
                {{ proposal.blocks.length === 1 ? '1 Bloco' : `${proposal.blocks.length} Blocos` }}.
              </p>
              <ForecastPreview v-if="data.isActive" :plan-id="planId" :schedule="changedSchedule" :subjects="data.subjects" />
            </section>
          </template>
          <p v-else-if="exceedsWeek" class="field__warning">
            Cada Disciplina ativa recebe ao menos um Bloco, então esta Volta passa do tempo de uma
            semana.
          </p>
          <p v-if="cycleError" class="field__error" role="alert">{{ cycleError }}</p>
          <p v-else-if="!data.round && weekTotal === 0" class="field__hint">{{ NO_AVAILABILITY }}</p>

          <div>
            <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
            <div v-if="success" class="alert alert--success plans-feedback" role="status">
              {{ success }}
            </div>
            <div class="actions-row">
              <button type="submit" class="button button--primary" :disabled="saving">
                {{ saving ? 'Salvando...' : data.round ? 'Salvar Disponibilidade' : 'Gerar Ciclo' }}
              </button>
              <button
                v-if="!data.round"
                type="button"
                class="button button--secondary"
                :disabled="saving"
                @click="submit(false)"
              >
                Salvar sem gerar
              </button>
            </div>
          </div>
        </form>

        <section v-if="data.round" class="model-section" aria-labelledby="titulo-volta">
          <h2 id="titulo-volta" ref="roundHeading" class="model-section__title" tabindex="-1">
            Volta {{ data.round.number }}
          </h2>
          <CycleRoundList :blocks="data.round.blocks" :subjects="data.subjects" hide-order />
          <p v-if="isRoundFinished(data.round)" class="field__warning">
            Esta Volta terminou. {{ ROUND_BLOCKED }}
          </p>
          <details v-else class="subject-card__topics">
            <summary>Ver e reordenar Blocos pendentes</summary>
            <BlockOrderList
              allow-skip
              :order="order"
              :round="data.round"
              :subjects="data.subjects"
            />
          </details>
        </section>
        <section v-else-if="proposal?.ok" class="model-section" aria-labelledby="titulo-previa-volta">
          <h2 id="titulo-previa-volta" class="model-section__title">Prévia da Volta</h2>
          <CycleRoundList :blocks="proposal.blocks" show-priority :subjects="data.subjects" />
        </section>
      </template>
    </template>
  </section>
</template>
