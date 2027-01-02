<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  getPlanService,
  getReviewService,
  getSchedulingService,
  getSessionService,
  getSubjectService,
} from '@/infrastructure/supabase';
import { useCurrentDay } from '@/modules/auth/composables/useCurrentDay';
import { formatExamDate } from '@/modules/plans/services/plan-rules';
import type { ReviewCompletion } from '@/modules/reviews/services/review-service';
import { nextBlock } from '@/modules/scheduling/services/block-rules';
import { formatMinutes } from '@/modules/scheduling/services/cycle-rules';
import type { CycleBlock } from '@/modules/scheduling/types';
import { subjectAndTopicNames } from '@/modules/subjects/services/subject-rules';
import type { Subject } from '@/modules/subjects/types';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import DeleteSessionConfirm from '../components/DeleteSessionConfirm.vue';
import SessionForm from '../components/SessionForm.vue';
import {
  SESSION_TYPE_LABELS,
  describeAccuracy,
  summarizeSessions,
} from '../services/session-rules';
import { SessionChangedError, SessionGoneError } from '../services/session-service';
import type { StudySession } from '../types';

const PAGE = 30;
const route = useRoute();
const router = useRouter();
const planId = String(route.params.id);

interface PageData {
  planName: string | null;
  subjects: Subject[];
  blocks: CycleBlock[];
  cycleFailed: boolean;
  sessions: StudySession[];
}
const empty: PageData = {
  planName: null,
  subjects: [],
  blocks: [],
  cycleFailed: false,
  sessions: [],
};

let reviewId = typeof route.query.revisao === 'string' ? route.query.revisao : null;
const fromReview = reviewId !== null;
const reviewOrigin = route.query.origem === 'inicio' ? '/' : `/planos/${planId}/revisoes`;
const completion = shallowRef<ReviewCompletion | null>(null);
let formLocked = false;
const setFormLocked = (value: boolean) => {
  formLocked = value;
};

const { data, loaded, loadError, reload } = useRemoteData<PageData>(
  async () => {
    const plan = (await getPlanService().list()).find((item) => item.id === planId);
    if (!plan) return empty;
    if (reviewId) {
      completion.value = await getReviewService().loadForCompletion(planId, reviewId);
      reviewId = null;
      formOpen.value = completion.value !== null;
      if (!completion.value) notice.value = 'Esta Revisão não está mais pendente.';
    }
    const [subjects, schedule, sessions] = await Promise.all([
      getSubjectService().listByPlan(planId),
      // Uma falha no Ciclo não deve esconder o histórico.
      getSchedulingService()
        .loadCurrent(planId)
        .catch(() => null),
      getSessionService().listByPlan(planId),
    ]);
    return {
      planName: plan.name,
      subjects,
      blocks: schedule?.round?.blocks ?? [],
      cycleFailed: schedule === null,
      sessions,
    };
  },
  empty,
  'Não foi possível carregar o histórico.',
);

const currentDay = useCurrentDay();

const linkBlockId = ref(typeof route.query.bloco === 'string' ? route.query.bloco : null);
const formOpen = ref(linkBlockId.value !== null);
const closing = ref(false);
const openButton = ref<HTMLButtonElement | null>(null);
const success = ref('');
const notice = ref('');
const editing = ref<StudySession | null>(null);
const deleting = ref<StudySession | null>(null);
const historyTitle = ref<HTMLElement | null>(null);
const stale = ref(false);
let deleteAttempted = false;
const markDeleteAttempted = () => {
  deleteAttempted = true;
};
const panelOpen = computed(() => formOpen.value || editing.value !== null || deleting.value !== null);
const limit = ref(PAGE);

const next = computed(() => nextBlock(data.value.blocks, data.value.subjects));
const totals = computed(() => summarizeSessions(data.value.sessions));
const names = computed(() => subjectAndTopicNames(data.value.subjects));

function clearFeedback() {
  success.value = '';
  notice.value = '';
}

function open() {
  if (closing.value) return;
  clearFeedback();
  linkBlockId.value = null;
  formOpen.value = true;
}

async function close(saved: boolean, problem = '') {
  const wasReview = completion.value !== null;
  if (wasReview && !saved && !problem && !formLocked) {
    await router.push(reviewOrigin);
    return;
  }
  completion.value = null;
  formLocked = false;
  formOpen.value = false;
  notice.value = problem;
  success.value = saved ? (wasReview ? 'Revisão concluída.' : 'Sessão registrada.') : '';
  closing.value = true;
  if (route.query.bloco || route.query.revisao) void router.replace({ query: {} });
  await nextTick();
  openButton.value?.focus();
  await reload();
  closing.value = false;
}

function startEdit(session: StudySession) {
  if (closing.value) return;
  clearFeedback();
  editing.value = session;
}

function startDelete(session: StudySession) {
  if (closing.value) return;
  clearFeedback();
  deleting.value = session;
}

async function finish(
  id: string,
  action: 'editar' | 'apagar',
  { saved = '', problem = '' }: { saved?: string; problem?: string } = {},
) {
  editing.value = null;
  deleting.value = null;
  deleteAttempted = false;
  closing.value = true;
  const fresh = await reload();
  stale.value = fresh === null && Boolean(saved || problem);
  success.value = saved;
  notice.value = problem;
  const index = data.value.sessions.findIndex((item) => item.id === id);
  if (index >= limit.value) limit.value = index + 1;
  closing.value = false;
  await nextTick();
  (document.getElementById(`${action}-${id}`) ?? historyTitle.value)?.focus();
}

watch(
  () => data.value.sessions,
  (list) => {
    stale.value = false;
    const target = deleting.value;
    if (!target) return;
    const index = list.findIndex((item) => item.id === target.id);
    if (index >= limit.value) limit.value = index + 1;
    if (index < 0 && deleteAttempted) {
      void finish(target.id, 'apagar', { saved: 'Sessão apagada.' });
    } else if (index < 0) {
      void finish(target.id, 'apagar', { problem: new SessionGoneError().message });
    } else if (list[index].version !== target.version) {
      void finish(target.id, 'apagar', { problem: new SessionChangedError().message });
    }
  },
);

const describeSession = (session: StudySession) =>
  `Sessão de ${names.value.get(session.subjectId)} em ${formatExamDate(session.date)}, ${formatMinutes(session.minutes)}`;

async function retryCycle() {
  await reload();
}
</script>

<template>
  <section class="card" aria-labelledby="titulo-sessoes">
    <div class="page-header">
      <div class="subject-card__info">
        <h1 id="titulo-sessoes" class="card__title">Sessões de estudo</h1>
        <p v-if="data.planName" class="muted-text subject-page__plan">{{ data.planName }}</p>
      </div>
      <button
        v-if="data.subjects.length > 0 && !panelOpen"
        ref="openButton"
        type="button"
        :aria-disabled="closing"
        class="button button--primary"
        @click="open"
      >
        Registrar Sessão
      </button>
    </div>

    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />
    <div v-if="success" class="alert alert--success plans-feedback" role="status">
      <span>{{ success }}</span>
      <RouterLink v-if="fromReview && reviewOrigin !== '/'" :to="reviewOrigin">
        Voltar para Revisões
      </RouterLink>
      <RouterLink v-else to="/">Ir para o início</RouterLink>
    </div>

    <template v-if="loaded">
      <template v-if="!data.planName">
        <p role="alert">Este Plano não está mais disponível.</p>
        <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
      </template>
      <template v-else-if="data.subjects.length === 0">
        <p>Cadastre uma Disciplina antes de registrar uma Sessão.</p>
        <RouterLink :to="`/planos/${planId}/disciplinas`" class="button button--primary">
          Cadastrar Disciplinas
        </RouterLink>
      </template>
      <template v-else>
        <ErrorAlert
          v-if="data.cycleFailed"
          message="Não foi possível carregar o Ciclo. Você ainda pode registrar uma Sessão sem Bloco."
          :retry="retryCycle"
        />
        <SessionForm
          v-if="formOpen"
          :plan-id="planId"
          :subjects="data.subjects"
          :next="next"
          :link-block-id="linkBlockId"
          :current-day="currentDay"
          :completion="completion ?? undefined"
          @saved="close(true)"
          @cancel="close(false)"
          @gone="close(false, $event)"
          @locked="setFormLocked"
          @stale="reload"
        />

        <section aria-labelledby="titulo-historico">
          <h2 id="titulo-historico" ref="historyTitle" class="model-section__title" tabindex="-1">
            Histórico
          </h2>
          <ErrorAlert v-if="notice" :message="notice" />
          <p v-if="notice && fromReview">
            <RouterLink :to="`/planos/${planId}/revisoes`">Ver Revisões</RouterLink>
          </p>
          <SessionForm
            v-if="editing"
            :plan-id="planId"
            :subjects="data.subjects"
            :current-day="currentDay"
            :session="editing"
            @saved="finish(editing.id, 'editar', { saved: 'Sessão atualizada.' })"
            @cancel="finish(editing.id, 'editar')"
            @gone="finish(editing.id, 'editar', { problem: $event })"
            @stale="reload"
          />
          <p v-if="stale">O histórico será exibido quando os dados forem recarregados.</p>
          <p v-else-if="data.sessions.length === 0">Nenhuma Sessão registrada neste Plano.</p>
          <template v-else>
            <p class="muted-text">
              Total: {{ formatMinutes(totals.minutes) }} · Aproveitamento:
              {{ describeAccuracy(totals.answered, totals.correct) }}
            </p>
            <ul class="plan-list">
              <li
                v-for="session in data.sessions.slice(0, limit)"
                :key="session.id"
                class="plan-item"
              >
                <div class="plan-item__info session-item">
                  <p class="plan-name">
                    {{ names.get(session.subjectId) }}
                    <span v-if="session.blockId" class="status-badge">Bloco do Ciclo</span>
                  </p>
                  <p v-if="session.topicId">{{ names.get(session.topicId) }}</p>
                  <p class="muted-text">
                    <time :datetime="session.date">{{ formatExamDate(session.date) }}</time>
                    · {{ SESSION_TYPE_LABELS[session.type] }}
                    <template v-if="session.answered !== null && session.correct !== null">
                      · {{ session.correct }}/{{ session.answered }} corretas ({{
                        describeAccuracy(session.answered, session.correct)
                      }})
                    </template>
                  </p>
                </div>
                <strong>{{ formatMinutes(session.minutes) }}</strong>
                <DeleteSessionConfirm
                  v-if="deleting?.id === session.id"
                  :session="deleting"
                  @attempted="markDeleteAttempted"
                  @deleted="finish(session.id, 'apagar', { saved: 'Sessão apagada.' })"
                  @cancel="finish(session.id, 'apagar')"
                  @refused="finish(session.id, 'apagar', { problem: $event })"
                />
                <div v-else-if="!panelOpen" class="actions-row session-item__full">
                  <button
                    :id="`editar-${session.id}`"
                    type="button"
                    class="button button--secondary"
                    :aria-label="`Editar ${describeSession(session)}`"
                    :aria-disabled="closing"
                    @click="startEdit(session)"
                  >
                    Editar
                  </button>
                  <button
                    :id="`apagar-${session.id}`"
                    type="button"
                    class="button button--danger"
                    :aria-label="`Apagar ${describeSession(session)}`"
                    :aria-disabled="closing"
                    @click="startDelete(session)"
                  >
                    Apagar
                  </button>
                </div>
              </li>
            </ul>
            <button
              v-if="data.sessions.length > limit"
              type="button"
              class="button button--secondary"
              @click="limit += PAGE"
            >
              Mostrar mais
            </button>
          </template>
        </section>
      </template>
    </template>
  </section>
</template>
