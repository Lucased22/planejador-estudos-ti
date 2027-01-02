<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import EmptyState from '@/shared/EmptyState.vue';
import PageHeader from '@/shared/PageHeader.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { getPlanService } from '@/infrastructure/supabase';
import ExamDate from '../components/ExamDate.vue';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import PlanActionConfirm from '../components/PlanActionConfirm.vue';
import PlanActionsMenu from '../components/PlanActionsMenu.vue';
import { syncPlanNav } from '../stores/usePlanNavStore';
import { errorMessage, useRemoteData, type SaveFailure } from '@/shared/useRemoteData';
import { PlanUnavailableError } from '../services/plan-service';
import type { Plan } from '../types';

const { data, loaded, loadError, reload } = useRemoteData(
  async () => {
    const service = getPlanService();
    const [current, archived] = await Promise.all([service.list(), service.listArchived()]);
    return { current, archived };
  },
  { current: [] as Plan[], archived: [] as Plan[] },
  'Não foi possível carregar os Planos.',
);
const plans = computed(() =>
  [...data.value.current].sort((a, b) => Number(b.isActive) - Number(a.isActive)),
);
const archived = computed(() => data.value.archived);

type Action = 'archive' | 'delete';
const confirming = shallowRef<{ plan: Plan; action: Action } | null>(null);
const heading = ref<InstanceType<typeof PageHeader> | null>(null);
const isConfirming = (plan: Plan) => confirming.value?.plan.id === plan.id;
watch(data, ({ current, archived: stored }) => {
  syncPlanNav(current);
  if (!confirming.value) return;
  const { plan, action } = confirming.value;
  if (!(action === 'archive' ? current : stored).some((item) => item.id === plan.id)) {
    confirming.value = null;
  }
});

function ask(plan: Plan, action: Action) {
  failure.value = null;
  success.value = null;
  confirming.value = { plan, action };
}

async function finish(message: string | null, error: string | null = null) {
  confirming.value = null;
  success.value = message;
  failure.value = error ? { message: error } : null;
  if (!(await reload())) failure.value = null;
  await nextTick();
  heading.value?.focus();
}

function done(wasActive = false) {
  if (!confirming.value) return reload();
  const { plan, action } = confirming.value;
  if (action === 'delete') return finish(`"${plan.name}" foi excluído definitivamente.`);
  const next = !wasActive
    ? ''
    : plans.value.length > 1
      ? ' Escolha outro Plano ativo.'
      : ' Crie um novo Plano para continuar.';
  return finish(`"${plan.name}" foi arquivado.${next}`);
}

async function cancel(attempted: boolean) {
  const id = confirming.value?.plan.id;
  confirming.value = null;
  if (attempted) await reload();
  await nextTick();
  (document.querySelector<HTMLElement>(`[data-action="${id}"]`) ?? heading.value)?.focus();
}
const activatingId = ref<string | null>(null);
const failure = ref<SaveFailure | null>(null);
const success = ref<string | null>(null);

async function activate(plan: Plan): Promise<void> {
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
      message: errorMessage(err, 'Não foi possível trocar o Plano ativo.'),
      retry: unavailable ? undefined : () => activate(plan),
    };
    if (unavailable && !(await reload())) failure.value = null;
  } finally {
    activatingId.value = null;
  }
}
</script>

<template>
  <section aria-labelledby="titulo-planos">
    <PageHeader
      ref="heading"
      title-id="titulo-planos"
      title="Planos"
      subtitle="Organize seus concursos e escolha o Plano ativo."
    >
      <RouterLink to="/planos/novo" class="button button--primary">
        <AppIcon name="plus" :size="16" />Novo Plano
      </RouterLink>
    </PageHeader>

    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <LoadState v-else :loaded="loaded" :error="loadError" @retry="reload" />
    <SaveFeedback :saving="false" :success="success" />

    <EmptyState
      v-if="loaded && plans.length === 0"
      icon="layers"
      :message="archived.length > 0 ? 'Todos os seus Planos estão arquivados.' : 'Você ainda não tem Planos.'"
    />
    <ul v-else-if="loaded" class="list stack">
      <li
        v-for="plan in plans"
        :key="plan.id"
        class="card split"
        :class="{ 'card--highlight': plan.isActive }"
      >
        <div class="split__main">
          <h2 class="plan-title">
            {{ plan.name }}
            <span v-if="plan.isActive" class="badge badge--success">Ativo</span>
          </h2>
          <p class="muted-text small-text"><ExamDate :date="plan.examDate" /></p>
        </div>
        <PlanActionConfirm
          v-if="confirming && isConfirming(plan)"
          :plan="{ ...confirming.plan, isActive: plan.isActive }"
          :action="confirming.action"
          @done="done(plan.isActive)"
          @cancel="cancel"
          @refused="finish(null, $event)"
        />
        <div v-else class="actions-row">
          <button
            v-if="!plan.isActive"
            type="button"
            class="button button--secondary"
            :disabled="activatingId !== null || confirming !== null"
            :aria-label="`${activatingId === plan.id ? 'Salvando' : 'Tornar ativo'}: ${plan.name}`"
            @click="activate(plan)"
          >
            {{ activatingId === plan.id ? 'Salvando...' : 'Tornar ativo' }}
          </button>
          <RouterLink
            :to="`/planos/${plan.id}/disciplinas`"
            class="button"
            :class="plan.isActive ? 'button--primary' : 'button--ghost'"
            :aria-label="`Disciplinas de ${plan.name}`"
          >
            Disciplinas
          </RouterLink>
          <RouterLink
            :to="`/planos/${plan.id}/ciclo`"
            class="button"
            :class="plan.isActive ? 'button--secondary' : 'button--ghost'"
            :aria-label="`Ciclo de ${plan.name}`"
          >
            Ciclo
          </RouterLink>
          <PlanActionsMenu
            :plan="plan"
            :disabled="activatingId !== null || confirming !== null"
            @archive="ask(plan, 'archive')"
          />
        </div>
      </li>
    </ul>

    <section v-if="archived.length > 0" class="archived" aria-labelledby="titulo-arquivados">
      <h2 id="titulo-arquivados" class="section__title">
        <AppIcon name="archive" />Planos arquivados
      </h2>
      <ul class="list card card--muted">
        <li v-for="plan in archived" :key="plan.id" class="list-item">
          <div class="list-item__info">
            <p class="item-title muted-text">{{ plan.name }}</p>
            <p class="muted-text small-text"><ExamDate :date="plan.examDate" /></p>
          </div>
          <PlanActionConfirm
            v-if="confirming && isConfirming(plan)"
            :plan="confirming.plan"
            :action="confirming.action"
            @done="done()"
            @cancel="cancel"
            @refused="finish(null, $event)"
          />
          <div v-else class="actions-row">
            <RouterLink
              :to="`/planos/${plan.id}/historico`"
              class="button button--secondary button--sm"
              :aria-label="`Histórico de ${plan.name}`"
            >
              Histórico
            </RouterLink>
            <button
              type="button"
              class="button button--ghost-danger button--sm"
              :data-action="plan.id"
              :disabled="activatingId !== null || confirming !== null"
              :aria-label="`Excluir ${plan.name}`"
              @click="ask(plan, 'delete')"
            >
              Excluir
            </button>
          </div>
        </li>
      </ul>
    </section>
  </section>
</template>

<style scoped>
.plan-title {
  margin: 0;
  font-size: var(--text-base);
}

.card--highlight .plan-title {
  font-size: var(--text-xl);
}

.split__main p {
  margin: var(--space-1) 0 0;
}

.archived {
  margin-top: var(--space-10);
}

.archived .section__title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-muted);
}

.archived .list-item:first-child {
  padding-top: 0;
  border-top: 0;
}
</style>
