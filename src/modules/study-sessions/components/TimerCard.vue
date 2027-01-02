<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { getSessionService, getTimerService } from '@/infrastructure/supabase';
import { detectBrowserTimezone } from '@/modules/auth/services/timezone';
import { todayInTimezone } from '@/modules/plans/services/plan-rules';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { errorMessage, useRemoteData, type SaveFailure } from '@/shared/useRemoteData';
import { BlockChangedError, SessionPlanUnavailableError } from '../services/session-service';
import {
  elapsedSeconds,
  formatElapsed,
  isEarlyFinish,
} from '../services/timer-rules';
import {
  TimerChangedError,
  TimerExistsError,
  TimerGoneError,
  type TimerContext,
} from '../services/timer-service';
import type { StudyTimer, TimedSession } from '../types';
import SessionForm from './SessionForm.vue';

const props = defineProps<{ planId: string }>();
const authStore = useAuthStore();

interface TimerData {
  timer: StudyTimer | null;
  context: TimerContext | null;
}

const { data, loaded, loadError, reload } = useRemoteData<TimerData>(
  async () => {
    const timer = await getTimerService().load();
    return { timer, context: timer ? await getTimerService().loadContext(timer) : null };
  },
  { timer: null, context: null },
  'Não foi possível carregar o Cronômetro.',
);

const timer = computed(() => data.value.timer);
const subjectName = computed(
  () => data.value.context?.subjects.find((s) => s.id === timer.value?.subjectId)?.name ?? '',
);
const blockMinutes = computed(
  () => data.value.context?.timedBlock?.block.minutes ?? timer.value?.blockMinutes ?? 0,
);

const now = ref(Date.now());
let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  tick = setInterval(() => (now.value = Date.now()), 1000);
});
onUnmounted(() => clearInterval(tick));

const elapsed = (item: StudyTimer, at: number) => elapsedSeconds(item, at + item.clockOffset);
const seconds = computed(() => (timer.value ? elapsed(timer.value, now.value) : 0));
const missing = computed(() => formatElapsed(Math.max(0, blockMinutes.value * 60 - seconds.value)));
const progress = computed(() =>
  blockMinutes.value > 0 ? Math.min(100, (seconds.value / (blockMinutes.value * 60)) * 100) : 0,
);
const cycleRevision = ref(0);

const step = ref<'idle' | 'early' | 'discard'>('idle');
const finishing = shallowRef<TimedSession | null>(null);
const formLocked = ref(false);
const saving = ref(false);
const failure = ref<SaveFailure | null>(null);
const success = ref('');
const root = ref<HTMLElement | null>(null);

const dayOf = (at: number) =>
  todayInTimezone(authStore.profile?.timezone ?? detectBrowserTimezone(), new Date(at));
const currentDay = () => dayOf(Date.now() + (timer.value?.clockOffset ?? 0));

async function focusFirst() {
  await nextTick();
  root.value?.querySelector<HTMLElement>('[data-timer-focus]')?.focus();
}

watch(
  () => [timer.value?.id, timer.value?.version].join(),
  () => {
    now.value = Date.now();
    step.value = 'idle';
    if (failure.value?.retry) failure.value = null;
    if (finishing.value && !formLocked.value) {
      finishing.value = null;
      failure.value = {
        message: (timer.value ? new TimerChangedError() : new TimerGoneError()).message,
      };
    }
  },
);

const isStale = (err: unknown) =>
  err instanceof TimerChangedError ||
  err instanceof TimerExistsError ||
  err instanceof TimerGoneError ||
  err instanceof BlockChangedError ||
  err instanceof SessionPlanUnavailableError;

async function run(action: () => Promise<void>, done?: () => void): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  failure.value = null;
  success.value = '';
  try {
    await action();
    await reload();
    step.value = 'idle';
    done?.();
    if (!finishing.value) void focusFirst();
  } catch (err) {
    const message = errorMessage(err, 'Não foi possível atualizar o Cronômetro.');
    if (isStale(err)) {
      await reload();
      step.value = 'idle';
      if (err instanceof BlockChangedError) cycleRevision.value++;
      failure.value = {
        message: err instanceof BlockChangedError ? 'O Ciclo mudou em outro dispositivo.' : message,
      };
    } else {
      failure.value = { message, retry: () => run(action, done) };
    }
  } finally {
    saving.value = false;
  }
}

function start(blockId: string) {
  const id = crypto.randomUUID();
  void run(() => getTimerService().start(id, props.planId, blockId));
}

function toggle() {
  const item = timer.value;
  if (!item) return;
  const service = getTimerService();
  void run(() => (item.startedAt === null ? service.resume(item) : service.pause(item)));
}

function openForm(id: string) {
  const item = timer.value;
  if (loadError.value) return;
  if (item?.id !== id) {
    failure.value = { message: new TimerGoneError().message };
    return;
  }
  if (item.startedAt !== null) {
    failure.value = { message: new TimerChangedError().message };
    return;
  }
  formLocked.value = false;
  finishing.value = { timer: item, date: dayOf(item.createdAt), seconds: elapsed(item, 0) };
}

function finish() {
  const item = timer.value;
  if (!item || saving.value) return;
  void run(
    async () => {
      if (item.startedAt !== null) await getTimerService().pause(item);
    },
    () => openForm(item.id),
  );
}

function ask(next: typeof step.value) {
  if (saving.value) return;
  failure.value = null;
  step.value = next;
  void focusFirst();
}

function requestFinish() {
  if (!timer.value) return;
  now.value = Date.now();
  if (isEarlyFinish(seconds.value, blockMinutes.value)) ask('early');
  else finish();
}

function discard() {
  const item = timer.value;
  if (!item) return;
  void run(
    () => getTimerService().discard(item),
    () => (success.value = 'Cronômetro descartado.'),
  );
}

async function closeForm(saved: string, problem = '') {
  const item = finishing.value?.timer;
  const uncertain = formLocked.value && !saved && !problem && item;
  finishing.value = null;
  formLocked.value = false;
  saving.value = true;
  await reload();
  if (uncertain && !loadError.value && timer.value?.id !== uncertain.id) {
    const history = await getSessionService()
      .listByPlan(uncertain.planId)
      .catch(() => []);
    if (history.some((session) => session.id === uncertain.id)) saved = 'Sessão registrada.';
    else problem = new TimerGoneError().message;
  }
  saving.value = false;
  success.value = saved;
  failure.value = problem ? { message: problem } : null;
  void focusFirst();
}
</script>

<template>
  <div ref="root">
    <ErrorAlert v-if="loadError" :message="loadError" :retry="reload" />
    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <SaveFeedback :saving="saving" />
    <div
      v-if="!saving && success"
      class="alert alert--success feedback"
      role="status"
      tabindex="-1"
      data-timer-focus
    >
      {{ success }}
    </div>

    <section
      v-if="timer && data.context"
      class="card card--highlight"
      aria-labelledby="titulo-cronometro"
    >
      <div class="split">
        <h2 id="titulo-cronometro" class="eyebrow">Cronômetro</h2>
        <span class="badge" :class="timer.startedAt === null ? 'badge--warning' : 'badge--success'">
          <AppIcon :name="timer.startedAt === null ? 'play' : 'pause'" :size="16" />
          {{ timer.startedAt === null ? 'Pausado' : 'Em andamento' }}
        </span>
      </div>
      <p class="headline">{{ subjectName }}</p>
      <p v-if="data.context.timedBlock?.topic" class="wrap-text timer-topic">
        {{ data.context.timedBlock.topic.name }}
      </p>
      <p v-if="timer.planId !== planId" class="muted-text">
        Este Cronômetro pertence a outro Plano.
      </p>
      <p class="timer-clock" role="timer" aria-label="Tempo decorrido">
        {{ formatElapsed(seconds) }}
      </p>
      <div class="timer-progress">
        <div class="progress" aria-hidden="true">
          <span :style="{ width: `${progress}%` }"></span>
        </div>
        <p class="field__hint">Bloco de {{ blockMinutes }} min</p>
      </div>

      <SessionForm
        v-if="finishing"
        :plan-id="finishing.timer.planId"
        :subjects="data.context.subjects"
        :next="data.context.timedBlock"
        :current-day="currentDay"
        :timed="finishing"
        @locked="formLocked = $event"
        @saved="closeForm('Sessão registrada.')"
        @cancel="closeForm('')"
        @gone="closeForm('', $event)"
        @stale="reload"
      />
      <div
        v-else-if="step === 'early'"
        class="confirm confirm--neutral"
        role="group"
        aria-labelledby="cronometro-cedo"
      >
        <p id="cronometro-cedo">
          Faltam {{ missing }} para completar o Bloco. Encerrar mesmo assim?
        </p>
        <div class="actions-row">
          <button
            type="button"
            class="button button--primary"
            :aria-disabled="saving"
            @click="finish"
          >
            Encerrar agora
          </button>
          <button
            type="button"
            class="button button--secondary"
            data-timer-focus
            :aria-disabled="saving"
            @click="ask('idle')"
          >
            Continuar estudando
          </button>
        </div>
      </div>
      <div
        v-else-if="step === 'discard'"
        class="confirm"
        role="group"
        aria-labelledby="cronometro-descarte"
      >
        <p id="cronometro-descarte">Descartar o Cronômetro sem registrar o tempo?</p>
        <div class="actions-row">
          <button
            type="button"
            class="button button--danger"
            :aria-disabled="saving"
            @click="discard"
          >
            Sim, descartar
          </button>
          <button
            type="button"
            class="button button--secondary"
            data-timer-focus
            :aria-disabled="saving"
            @click="ask('idle')"
          >
            Cancelar
          </button>
        </div>
      </div>
      <div v-else class="actions-row">
        <button
          type="button"
          class="button button--primary"
          data-timer-focus
          :aria-disabled="saving"
          @click="requestFinish"
        >
          <AppIcon name="check" :size="16" />Finalizar
        </button>
        <button
          type="button"
          class="button button--secondary"
          :aria-disabled="saving"
          @click="toggle"
        >
          {{ timer.startedAt === null ? 'Retomar' : 'Pausar' }}
        </button>
        <button
          type="button"
          class="button button--ghost-danger"
          :aria-disabled="saving"
          @click="ask('discard')"
        >
          Descartar
        </button>
      </div>
    </section>

    <slot
      v-else-if="loaded || loadError" :start="start" :starting="saving || !loaded"
      :revision="cycleRevision"
    />
  </div>
</template>

<style scoped>
.eyebrow {
  margin: 0;
}

.timer-topic {
  margin: var(--space-1) 0 0;
}

.timer-clock {
  margin: var(--space-5) 0 var(--space-3);
  font-size: clamp(2.75rem, 9vw, 3.75rem);
  font-weight: 650;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.timer-progress {
  display: grid;
  gap: var(--space-2);
  margin-bottom: var(--space-5);
}
</style>
