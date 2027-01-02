<script setup lang="ts">
import SaveFeedback from '@/shared/SaveFeedback.vue';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { getReviewService, getSessionService, getTimerService } from '@/infrastructure/supabase';
import {
  ReviewChangedError,
  type ReviewCompletion,
} from '@/modules/reviews/services/review-service';
import type { CalendarDate } from '@/modules/plans/types';
import type { NextBlock } from '@/modules/scheduling/services/block-rules';
import type { Subject } from '@/modules/subjects/types';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import {
  MAX_QUESTIONS,
  MAX_SESSION_MINUTES,
  SESSION_TYPE_LABELS,
  remainingMinutes,
  validateSession,
  type SessionErrors,
} from '../services/session-rules';
import {
  BlockChangedError,
  SessionChangedError,
  SessionGoneError,
  SessionPlanUnavailableError,
  SessionValidationError,
} from '../services/session-service';
import { formatElapsed, needsTimeConfirmation, studiedMinutes } from '../services/timer-rules';
import { TimerChangedError, TimerGoneError } from '../services/timer-service';
import type { BlockLink, SessionInput, SessionType, StudySession, TimedSession } from '../types';

const props = withDefaults(
  defineProps<{
    planId: string;
    subjects: Subject[];
    next?: NextBlock | null;
    linkBlockId?: string | null;
    currentDay: () => CalendarDate;
    session?: StudySession;
    timed?: TimedSession;
    completion?: ReviewCompletion;
  }>(),
  { next: null, linkBlockId: null, session: undefined, timed: undefined, completion: undefined },
);
const emit = defineEmits<{
  saved: [];
  cancel: [];
  stale: [];
  gone: [message: string];
  locked: [value: boolean];
}>();

const editing = ref<StudySession | null>(props.session ?? null);

const sessionId = crypto.randomUUID();
// O Bloco fica fixo enquanto o formulário está aberto, para detectar mudanças remotas.
const isReview = props.completion !== undefined;
const target = ref<NextBlock | null>(editing.value || isReview ? null : props.next);
const linked = ref(
  target.value !== null && (props.timed !== undefined || target.value.block.id === props.linkBlockId),
);
const today = ref(props.currentDay());
const remainder = ref<'keep' | 'close' | ''>('');
const remainderError = ref(false);

type Field = number | '';
const form = reactive({
  subjectId: '',
  topicId: '',
  type: 'theory' as SessionType,
  date: today.value,
  minutes: '' as Field,
  answered: '' as Field,
  correct: '' as Field,
});
function fill(session: StudySession) {
  Object.assign(form, {
    subjectId: session.subjectId,
    topicId: session.topicId ?? '',
    type: session.type,
    date: session.date,
    minutes: session.minutes,
    answered: session.answered ?? '',
    correct: session.correct ?? '',
  });
}
if (editing.value) fill(editing.value);
if (props.completion) {
  form.subjectId = props.completion.review.subjectId;
  form.topicId = props.completion.review.topicId;
  form.type = 'review';
  form.minutes = props.completion.minutes;
}
const measured = props.timed ? studiedMinutes(props.timed.seconds) : 0;
const confirmMeasured = computed(
  () =>
    props.timed !== undefined &&
    needsTimeConfirmation(
      props.timed.seconds,
      target.value?.block.minutes ?? props.timed.timer.blockMinutes,
    ),
);
if (props.timed) {
  form.subjectId = props.timed.timer.subjectId;
  form.date = props.timed.date;
  form.minutes = confirmMeasured.value ? '' : measured;
}
const errors = ref<SessionErrors>({});
const saving = ref(false);
const failure = ref<SaveFailure | null>(
  props.linkBlockId && !linked.value
    ? { message: 'O Ciclo mudou desde que você viu esse Bloco. Confira antes de registrar.' }
    : null,
);
const attempted = ref(false);
// Depois de uma falha a Sessão pode ter sido gravada; só a mesma gravação pode ser repetida.
const locked = computed(() => saving.value || attempted.value);
watch(locked, (value) => emit('locked', value));
const formElement = ref<HTMLFormElement | null>(null);
let refreshing = false;

const subject = computed(() => props.subjects.find((s) => s.id === form.subjectId));
const toNumber = (value: Field) => (value === '' ? null : value);
const remaining = computed(() =>
  linked.value && target.value
    ? remainingMinutes(target.value.block.minutes, toNumber(form.minutes) ?? 0)
    : 0,
);

function applyTarget() {
  if (!linked.value || !target.value) return;
  form.subjectId = target.value.block.subjectId;
  form.topicId = target.value.topic?.id ?? '';
  form.type = target.value.type;
}
applyTarget();
watch(linked, applyTarget);
watch(props.currentDay, (day) => {
  if (locked.value) return;
  if (!editing.value && !props.timed && form.date === today.value) form.date = day;
  today.value = day;
});
onMounted(() =>
  formElement.value
    ?.querySelector<HTMLElement>(isReview ? '#sessao-minutos' : 'input, select:not(:disabled)')
    ?.focus(),
);

watch(
  () => props.next,
  (latest) => {
    if (props.timed) {
      if (!refreshing) return;
      const confirmed = confirmMeasured.value;
      refreshing = false;
      remainder.value = '';
      target.value = latest;
      linked.value = latest !== null;
      if (!confirmed && confirmMeasured.value) form.minutes = '';
      return;
    }
    if (isReview || editing.value || locked.value || (linked.value && !refreshing)) return;
    if (refreshing) {
      form.minutes = '';
      remainder.value = '';
    }
    refreshing = false;
    target.value = latest;
    linked.value = linked.value && latest !== null;
    applyTarget();
  },
);

function changeSubject() {
  form.topicId = '';
}

async function loadCurrentVersion(id: string, message: string): Promise<void> {
  saving.value = true;
  failure.value = null;
  emit('stale');
  try {
    const list = await getSessionService().listByPlan(props.planId);
    const current = list.find((item) => item.id === id);
    if (!current) {
      emit('gone', new SessionGoneError().message);
      return;
    }
    editing.value = current;
    fill(current);
    attempted.value = false;
    failure.value = { message };
  } catch {
    failure.value = {
      message: 'Esta Sessão mudou em outro dispositivo e não foi possível recarregá-la.',
      retry: () => loadCurrentVersion(id, message),
    };
  } finally {
    saving.value = false;
  }
}

async function save(input: SessionInput, block: BlockLink | null): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  attempted.value = true;
  failure.value = null;
  try {
    if (props.completion) {
      await getReviewService().complete(props.completion.review, sessionId, input, today.value);
    } else if (props.timed) {
      await getTimerService().finish(props.timed.timer, input, block, today.value);
    } else if (editing.value) {
      await getSessionService().update(editing.value, input, today.value);
    } else {
      await getSessionService().record(sessionId, props.planId, input, block, today.value);
    }
    emit('saved');
  } catch (err) {
    const message = errorMessage(err, 'Não foi possível registrar a Sessão.');
    if (err instanceof SessionChangedError && editing.value) {
      await loadCurrentVersion(editing.value.id, message);
    } else if (
      err instanceof SessionGoneError ||
      err instanceof ReviewChangedError ||
      err instanceof TimerChangedError ||
      err instanceof TimerGoneError
    ) {
      emit('gone', message);
    } else if (err instanceof BlockChangedError) {
      attempted.value = false;
      refreshing = true;
      failure.value = { message };
      emit('stale');
    } else if (err instanceof SessionPlanUnavailableError || err instanceof SessionValidationError) {
      attempted.value = false;
      failure.value = { message };
    } else {
      failure.value = {
        message: editing.value
          ? message
          : `${message} Tente novamente para confirmar sem duplicar a Sessão.`,
        retry: () => save(input, block),
      };
    }
  } finally {
    saving.value = false;
  }
}

function submit() {
  if (locked.value) return;
  failure.value = null;
  today.value = props.currentDay();
  const result = validateSession(
    {
      subjectId: form.subjectId,
      topicId: form.topicId || null,
      type: form.type,
      date: form.date,
      minutes: toNumber(form.minutes) ?? Number.NaN,
      answered: toNumber(form.answered),
      correct: toNumber(form.correct),
    },
    today.value,
  );
  errors.value = result.valid ? {} : result.errors;
  remainderError.value = remaining.value > 0 && !remainder.value;
  if (!result.valid || remainderError.value) return;
  const block =
    linked.value && target.value
      ? {
          id: target.value.block.id,
          version: target.value.block.version,
          keepRemainder: remaining.value > 0 && remainder.value === 'keep',
        }
      : null;
  void save(result.value, block);
}

const describe = (key: keyof SessionInput) => (errors.value[key] ? `sessao-${key}-erro` : undefined);
</script>

<template>
  <form ref="formElement" class="form-stack" novalidate @submit.prevent="submit">
    <fieldset class="fieldset form-stack" :disabled="locked">
      <legend class="section__title">
        {{
          completion
            ? 'Concluir Revisão'
            : editing
              ? 'Editar Sessão'
              : timed
                ? 'Finalizar Cronômetro'
                : 'Registrar Sessão'
        }}
      </legend>
      <p v-if="completion" class="muted-text">
        A duração sugerida é {{ completion.minutes }} min. Informe o tempo realmente estudado.
      </p>
      <template v-if="timed">
        <p v-if="target">Vinculada ao Bloco de {{ target.block.minutes }} min.</p>
        <p v-else class="field__warning" role="status">
          O Bloco deste Cronômetro não está mais pendente. A Sessão será gravada sem alterar o
          Ciclo.
        </p>
        <div v-if="confirmMeasured" class="alert alert--error" role="alert">
          <span>
            O Cronômetro marcou {{ formatElapsed(timed.seconds) }}, mais que o dobro do Bloco ou
            que 4 horas. Confirme o tempo realmente estudado.
          </span>
          <button
            v-if="measured <= MAX_SESSION_MINUTES"
            type="button"
            class="button button--secondary"
            @click="form.minutes = measured"
          >
            Usar {{ measured }} min
          </button>
        </div>
      </template>
      <p v-if="editing?.blockId" class="muted-text">
        Editar esta Sessão não altera o Bloco vinculado.
      </p>

      <label v-if="target && !timed" class="checkbox panel">
        <input v-model="linked" type="checkbox" />
        <span>
          Vincular ao próximo Bloco: {{ target.subjectName }} ({{ target.block.minutes }} min)
        </span>
      </label>

      <fieldset class="fieldset--group">
        <legend>Conteúdo</legend>
        <div class="form-grid">
          <div class="field">
            <label for="sessao-disciplina" class="field__label">Disciplina</label>
            <select
              id="sessao-disciplina"
              v-model="form.subjectId"
              class="select"
              :disabled="linked || editing !== null || timed !== undefined || isReview"
              :aria-invalid="Boolean(errors.subjectId)"
              :aria-describedby="describe('subjectId')"
              @change="changeSubject"
            >
              <option value="" disabled>Escolha uma Disciplina</option>
              <option v-for="item in subjects" :key="item.id" :value="item.id">
                {{ item.name }}{{ item.isActive ? '' : ' (inativa)' }}
              </option>
            </select>
            <p v-if="errors.subjectId" id="sessao-subjectId-erro" class="field__error" role="alert">
              {{ errors.subjectId }}
            </p>
          </div>

          <div class="field">
            <label for="sessao-topico" class="field__label">Tópico (opcional)</label>
            <select id="sessao-topico" v-model="form.topicId" class="select">
              <option value="">Sem Tópico</option>
              <option v-for="topic in subject?.topics ?? []" :key="topic.id" :value="topic.id">
                {{ topic.name }}
              </option>
            </select>
          </div>
        </div>
      </fieldset>

      <fieldset class="fieldset--group">
        <legend>Estudo</legend>
        <div class="form-grid">
          <div class="field">
            <label for="sessao-tipo" class="field__label">Tipo</label>
            <select id="sessao-tipo" v-model="form.type" class="select" :disabled="isReview">
              <option v-for="(label, value) in SESSION_TYPE_LABELS" :key="value" :value="value">
                {{ label }}
              </option>
            </select>
          </div>
          <div class="field">
            <label for="sessao-data" class="field__label">Data</label>
            <input
              id="sessao-data"
              v-model="form.date"
              type="date"
              class="input"
              :max="today"
              :aria-invalid="Boolean(errors.date)"
              :aria-describedby="describe('date')"
              @focus="today = currentDay()"
            />
            <p v-if="errors.date" id="sessao-date-erro" class="field__error" role="alert">
              {{ errors.date }}
            </p>
          </div>
          <div class="field">
            <label for="sessao-minutos" class="field__label">Tempo estudado (min)</label>
            <input
              id="sessao-minutos"
              v-model="form.minutes"
              type="number"
              inputmode="numeric"
              min="1"
              :max="MAX_SESSION_MINUTES"
              class="input"
              :aria-invalid="Boolean(errors.minutes)"
              :aria-describedby="describe('minutes')"
            />
            <p v-if="errors.minutes" id="sessao-minutes-erro" class="field__error" role="alert">
              {{ errors.minutes }}
            </p>
          </div>
        </div>
      </fieldset>

      <fieldset v-if="remaining > 0" class="fieldset remaining">
        <legend class="field__label">Faltaram {{ remaining }} min do Bloco. O que fazer?</legend>
        <div class="choice-group">
          <label class="choice">
            <input v-model="remainder" type="radio" name="restante" value="keep" />
            Manter {{ remaining }} min como próximo Bloco
          </label>
          <label class="choice">
            <input v-model="remainder" type="radio" name="restante" value="close" />
            Encerrar o Bloco
          </label>
        </div>
        <p v-if="remainderError && !remainder" class="field__error" role="alert">
          Escolha o que fazer com o restante do Bloco.
        </p>
      </fieldset>

      <fieldset class="fieldset--group">
        <legend>Questões</legend>
        <div class="form-grid">
          <div class="field">
            <label for="sessao-respondidas" class="field__label">Questões respondidas (opcional)</label>
            <input
              id="sessao-respondidas"
              v-model="form.answered"
              type="number"
              inputmode="numeric"
              min="1"
              :max="MAX_QUESTIONS"
              class="input"
              :aria-invalid="Boolean(errors.answered)"
              :aria-describedby="describe('answered')"
            />
            <p v-if="errors.answered" id="sessao-answered-erro" class="field__error" role="alert">
              {{ errors.answered }}
            </p>
          </div>
          <div class="field">
            <label for="sessao-corretas" class="field__label">Questões corretas</label>
            <input
              id="sessao-corretas"
              v-model="form.correct"
              type="number"
              inputmode="numeric"
              min="0"
              :max="form.answered || MAX_QUESTIONS"
              class="input"
              :aria-invalid="Boolean(errors.correct)"
              :aria-describedby="describe('correct')"
            />
            <p v-if="errors.correct" id="sessao-correct-erro" class="field__error" role="alert">
              {{ errors.correct }}
            </p>
          </div>
        </div>
      </fieldset>
    </fieldset>

    <div>
      <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
      <SaveFeedback :saving="saving" />
      <div class="actions-row">
        <button v-if="!attempted" type="submit" class="button button--primary">
          Salvar Sessão
        </button>
        <button v-if="!saving" type="button" class="button button--secondary" @click="emit('cancel')">
          {{ timed ? 'Voltar ao Cronômetro' : attempted ? 'Fechar e ver histórico' : 'Cancelar' }}
        </button>
      </div>
    </div>
  </form>
</template>

<style scoped>
.form-stack > p {
  margin: 0;
}

.checkbox.panel {
  padding: var(--space-2) var(--space-3);
}

.remaining {
  padding: var(--space-3);
  border-radius: var(--radius);
  background: var(--color-warning-bg);
}

.remaining legend {
  float: left;
  width: 100%;
}

.remaining .choice-group {
  clear: both;
  margin: 0;
  padding-top: var(--space-2);
}
</style>
