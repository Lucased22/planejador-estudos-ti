<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';
import {
  getPlanService,
  getSchedulingService,
  getSessionService,
  getSubjectService,
} from '@/infrastructure/supabase';
import { detectBrowserTimezone } from '@/modules/auth/services/timezone';
import { formatExamDate, todayInTimezone } from '@/modules/plans/services/plan-rules';
import { nextBlock } from '@/modules/scheduling/services/block-rules';
import { formatMinutes } from '@/modules/scheduling/services/cycle-rules';
import type { CycleBlock } from '@/modules/scheduling/types';
import type { Subject } from '@/modules/subjects/types';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import SessionForm from '../components/SessionForm.vue';
import {
  SESSION_TYPE_LABELS,
  describeAccuracy,
  summarizeSessions,
} from '../services/session-rules';
import type { StudySession } from '../types';

const PAGE = 30;
const route = useRoute();
const router = useRouter();
const planId = String(route.params.id);
const authStore = useAuthStore();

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

const { data, loaded, loadError, reload } = useRemoteData<PageData>(
  async () => {
    const plan = (await getPlanService().list()).find((item) => item.id === planId);
    if (!plan) return empty;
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

const currentDay = () =>
  todayInTimezone(authStore.profile?.timezone ?? detectBrowserTimezone(), new Date());

const linkBlockId = ref(typeof route.query.bloco === 'string' ? route.query.bloco : null);
const formOpen = ref(linkBlockId.value !== null);
const closing = ref(false);
const openButton = ref<HTMLButtonElement | null>(null);
const success = ref(false);
const limit = ref(PAGE);

const next = computed(() => nextBlock(data.value.blocks, data.value.subjects));
const totals = computed(() => summarizeSessions(data.value.sessions));
const names = computed(
  () =>
    new Map(
      data.value.subjects.flatMap((s) => [
        [s.id, s.name] as const,
        ...s.topics.map((t) => [t.id, t.name] as const),
      ]),
    ),
);

function open() {
  if (closing.value) return;
  success.value = false;
  linkBlockId.value = null;
  formOpen.value = true;
}

async function close(saved: boolean) {
  formOpen.value = false;
  success.value = saved;
  closing.value = true;
  if (route.query.bloco) void router.replace({ query: {} });
  await nextTick();
  openButton.value?.focus();
  await reload();
  closing.value = false;
}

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
        v-if="data.subjects.length > 0 && !formOpen"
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
      <span>Sessão registrada.</span>
      <RouterLink to="/">Ir para o início</RouterLink>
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
          @saved="close(true)"
          @cancel="close(false)"
          @stale="reload"
        />

        <section aria-labelledby="titulo-historico">
          <h2 id="titulo-historico" class="model-section__title">Histórico</h2>
          <p v-if="data.sessions.length === 0">Nenhuma Sessão registrada neste Plano.</p>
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
