<script setup lang="ts">
import EmptyState from '@/shared/EmptyState.vue';
import PageHeader from '@/shared/PageHeader.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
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
const dayShare = (value: Field) => {
  const positive = (v: Field) => (typeof v === 'number' && v > 0 ? v : 0);
  const max = Math.max(...form.minutes.map(positive));
  return max > 0 ? `${(positive(value) / max) * 100}%` : '0%';
};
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
  <section aria-labelledby="titulo-ciclo">
    <PageHeader title-id="titulo-ciclo" title="Disponibilidade e Ciclo" :subtitle="data.planName" />

    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />

    <template v-if="loaded">
      <EmptyState v-if="!data.planName" alert message="Este Plano não está mais disponível.">
        <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
      </EmptyState>

      <template v-else>
        <p v-if="cycleSubjects.length === 0" class="alert alert--warning feedback">
          {{ NO_SUBJECTS }}
        </p>

        <form
          class="card form-stack"
          novalidate
          @submit.prevent="submit(!data.round)"
          @input="success = null; cycleError = null"
        >
          <fieldset class="fieldset" :disabled="saving">
            <legend class="section__title">Minutos por dia</legend>
            <div class="week">
              <div v-for="(day, index) in WEEKDAYS" :key="day" class="week__day">
                <label :for="`dia-${index}`" class="field__label">{{ day }}</label>
                <div class="week__bar" aria-hidden="true">
                  <span :style="{ '--share': dayShare(form.minutes[index]) }"></span>
                </div>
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
            <p class="week__total"><span class="muted-text">Total na semana</span> <strong>{{ formatMinutes(weekTotal) }}</strong></p>
          </fieldset>

          <div class="form-grid">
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
            <section v-if="changedSchedule" class="panel" aria-labelledby="titulo-nova-previsao">
              <h2 id="titulo-nova-previsao" class="section__title">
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
            <SaveFeedback :saving="false" :success="success" />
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

        <section v-if="data.round" class="card card--stacked" aria-labelledby="titulo-volta">
          <h2 id="titulo-volta" ref="roundHeading" class="section__title" tabindex="-1">
            Volta {{ data.round.number }}
          </h2>
          <CycleRoundList :blocks="data.round.blocks" :subjects="data.subjects" hide-order />
          <p v-if="isRoundFinished(data.round)" class="field__warning">
            Esta Volta terminou. {{ ROUND_BLOCKED }}
          </p>
          <details v-else class="disclosure" open>
            <summary>Ver e reordenar Blocos pendentes</summary>
            <BlockOrderList
              allow-skip
              :order="order"
              :round="data.round"
              :subjects="data.subjects"
            />
          </details>
        </section>
        <section v-else-if="proposal?.ok" class="card card--stacked" aria-labelledby="titulo-previa-volta">
          <h2 id="titulo-previa-volta" class="section__title">Prévia da Volta</h2>
          <CycleRoundList :blocks="proposal.blocks" show-priority :subjects="data.subjects" />
        </section>
      </template>
    </template>
  </section>
</template>

<style scoped>
.week {
  display: grid;
  gap: var(--space-2);
}

.week__day {
  display: grid;
  grid-template-columns: 5.5rem minmax(0, 1fr) 6rem;
  align-items: center;
  gap: var(--space-1) var(--space-3);
}

.week__day .field__error {
  grid-column: 1 / -1;
}

.week__bar {
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--color-surface-muted);
  overflow: hidden;
}

.week__bar span {
  display: block;
  width: var(--share);
  height: 100%;
  border-radius: inherit;
  background: var(--color-chart);
}

.week__total {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-3);
  margin: var(--space-4) 0 0;
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}

.week__total strong {
  font-size: var(--text-xl);
}

@media (min-width: 720px) {
  .week {
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }

  .week__day {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto 1fr;
    align-items: start;
    text-align: center;
  }

  .week__day .input {
    text-align: center;
    padding-inline: var(--space-1);
  }

  .week__bar {
    order: -1;
    display: flex;
    align-items: flex-end;
    justify-self: center;
    width: 28px;
    height: 72px;
    border-radius: var(--radius-sm);
  }

  .week__bar span {
    width: 100%;
    height: var(--share);
  }
}
</style>
