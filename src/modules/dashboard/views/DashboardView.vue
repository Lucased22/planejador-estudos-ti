<script setup lang="ts">
import EmptyState from '@/shared/EmptyState.vue';
import PageHeader from '@/shared/PageHeader.vue';
import { computed, ref } from 'vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { getDashboardService } from '@/infrastructure/supabase';
import { useToday } from '@/modules/auth/composables/useCurrentDay';
import { detectBrowserTimezone } from '@/modules/auth/services/timezone';
import { formatExamDate } from '@/modules/plans/services/plan-rules';
import { WEEKDAYS, formatMinutes, priorityOf } from '@/modules/scheduling/services/cycle-rules';
import { SESSION_TYPE_LABELS } from '@/modules/study-sessions/services/session-rules';
import LoadState from '@/shared/LoadState.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import BarChart from '../components/BarChart.vue';
import {
  MIN_QUESTIONS,
  computeDashboard,
  formatAccuracy,
  type DashboardPeriod,
} from '../services/dashboard-metrics';
import type { DashboardData } from '../services/dashboard-service';

const authStore = useAuthStore();
const today = useToday();
const period = ref<DashboardPeriod>('week');
const periods: { value: DashboardPeriod; label: string }[] = [
  { value: 'week', label: 'Esta semana' },
  { value: 'all', label: 'Todo o período' },
];
const minuteSteps = [5, 10, 15, 30, 60, 120, 180, 240, 360, 600, 1200, 3000, 6000, 12000];
const shortDays = WEEKDAYS.map((day) => day.slice(0, 3));

const { data, loaded, loadError, reload } = useRemoteData<DashboardData | null>(
  () => getDashboardService().load(),
  null,
  'Não foi possível carregar o Painel.',
);

const metrics = computed(() => {
  void today.value;
  if (!data.value) return null;
  const { sessions, reviews, availability, subjects } = data.value;
  return computeDashboard({
    sessions,
    reviews,
    availability,
    subjectIds: subjects.map((s) => s.id),
    now: new Date(),
    timezone: authStore.profile?.timezone ?? detectBrowserTimezone(),
    period: period.value,
  });
});

const names = computed(() => new Map(data.value?.subjects.map((s) => [s.id, s.name])));
const priorities = computed(
  () => new Map(data.value?.subjects.map((s) => [s.id, priorityOf(s)])),
);
const unstudied = computed(() => {
  const studied = new Set(metrics.value?.bySubject.map((row) => row.subjectId));
  return (data.value?.subjects ?? [])
    .filter((s) => s.isActive && !studied.has(s.id))
    .map((s) => s.name);
});
const nameOf = (id: string) => names.value.get(id) ?? '';
const ranked = computed(() => metrics.value?.accuracy.filter((row) => row.ratio !== null) ?? []);
const percent = (value: number) => `${Math.round(value)}%`;
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
</script>

<template>
  <section aria-labelledby="titulo-painel">
    <PageHeader title-id="titulo-painel" title="Painel" :subtitle="data?.plan.name">
      <div v-if="data" class="actions-row">
        <RouterLink :to="`/planos/${data.plan.id}/sessoes`" class="button button--secondary">
          Sessões
        </RouterLink>
        <RouterLink :to="`/planos/${data.plan.id}/revisoes`" class="button button--secondary">
          Revisões
        </RouterLink>
      </div>
    </PageHeader>

    <LoadState
      :loaded="loaded"
      :error="loadError"
      loading-text="Carregando Painel..."
      @retry="reload"
    />

    <EmptyState v-if="loaded && !data" icon="chart" message="O Painel mostra o Plano ativo. Crie ou ative um Plano para acompanhar seus estudos.">
      <RouterLink to="/planos" class="button button--primary">Ir para Planos</RouterLink>
    </EmptyState>

    <template v-if="data && metrics">
      <dl class="dashboard-stats">
        <div class="card dashboard-stat">
          <dt>Estudado na semana</dt>
          <dd class="dashboard-stat__value">{{ formatMinutes(metrics.week.minutes) }}</dd>
          <dd v-if="metrics.week.progress !== null" class="muted-text">
            {{ Math.floor((metrics.week.minutes * 100) / metrics.week.goal) }}% da meta de
            {{ formatMinutes(metrics.week.goal) }}
          </dd>
          <dd v-if="metrics.week.progress !== null" class="progress">
            <span
              role="progressbar"
              aria-label="Progresso da meta semanal"
              aria-valuemin="0"
              :aria-valuemax="metrics.week.goal"
              :aria-valuenow="Math.min(metrics.week.minutes, metrics.week.goal)"
              :style="{ width: Math.min(100, (metrics.week.minutes * 100) / metrics.week.goal) + '%' }"
            ></span>
          </dd>
          <dd v-else class="muted-text">
            Sem meta.
            <RouterLink :to="`/planos/${data.plan.id}/ciclo`">Informar Disponibilidade</RouterLink>
          </dd>
        </div>
        <div class="card dashboard-stat">
          <dt>Sequência de estudos</dt>
          <dd class="dashboard-stat__value">{{ plural(metrics.streak, 'dia', 'dias') }}</dd>
          <dd class="muted-text">Dias seguidos com Sessão</dd>
        </div>
        <div class="card dashboard-stat">
          <dt>Revisões pendentes</dt>
          <dd class="dashboard-stat__value">{{ metrics.reviews.pending }}</dd>
          <dd class="muted-text">
            <span :class="{ 'dashboard-stat__late': metrics.reviews.overdue > 0 }">
              {{ plural(metrics.reviews.overdue, 'vencida', 'vencidas') }}
            </span>
            · {{ metrics.reviews.today }} para hoje
          </dd>
        </div>
      </dl>

      <section class="card" aria-labelledby="painel-semana">
        <h2 id="painel-semana" class="card__title">Semana atual</h2>
        <p class="card__subtitle">
          De {{ formatExamDate(metrics.week.start) }} a {{ formatExamDate(metrics.week.end) }}
        </p>
        <BarChart
          :labels="shortDays"
          :values="metrics.week.days.map((d) => d.minutes)"
          :format="formatMinutes" :steps="minuteSteps"
        />
        <details class="disclosure">
          <summary>Ver tempo por dia</summary>
          <ul class="list">
            <li v-for="(day, i) in metrics.week.days" :key="day.date" class="list-item">
              <span>{{ WEEKDAYS[i] }}, {{ formatExamDate(day.date) }}</span>
              <strong>{{ formatMinutes(day.minutes) }}</strong>
            </li>
          </ul>
        </details>
      </section>

      <section class="section" aria-labelledby="painel-distribuicao">
        <div class="split distribution-head">
          <h2 id="painel-distribuicao" class="card__title">Distribuição do tempo</h2>
          <fieldset class="fieldset">
            <legend class="visually-hidden">Período</legend>
            <div class="choice-group">
              <label v-for="option in periods" :key="option.value" class="choice">
                <input v-model="period" type="radio" name="periodo" :value="option.value" />
                {{ option.label }}
              </label>
            </div>
          </fieldset>
        </div>
        <EmptyState
          v-if="metrics.bySubject.length === 0"
          icon="chart"
          :message="period === 'week' ? 'Nenhuma Sessão registrada nesta semana.' : 'Nenhuma Sessão registrada neste Plano.'"
        />
        <div v-else class="grid">
          <div class="card">
            <h3 class="dashboard-subtitle">Por Disciplina</h3>
            <BarChart
              horizontal
              :labels="metrics.bySubject.map((row) => nameOf(row.subjectId))"
              :values="metrics.bySubject.map((row) => row.minutes)"
              :format="formatMinutes" :steps="minuteSteps"
            />
            <ul class="list">
              <li v-for="row in metrics.bySubject" :key="row.subjectId" class="list-item">
                <div class="list-item__info">
                  <p class="item-title">{{ nameOf(row.subjectId) }}</p>
                  <p class="muted-text small-text">Prioridade {{ priorities.get(row.subjectId) }}</p>
                </div>
                <span>
                  <strong>{{ formatMinutes(row.minutes) }}</strong>
                  <span class="muted-text"> · {{ percent(row.share * 100) }}</span>
                </span>
              </li>
            </ul>
            <p v-if="unstudied.length > 0" class="muted-text">
              Sem estudo no período: {{ unstudied.join(', ') }}.
            </p>
          </div>
          <div class="card">
            <h3 class="dashboard-subtitle">Por tipo</h3>
            <BarChart
              horizontal
              :labels="metrics.byType.map((row) => SESSION_TYPE_LABELS[row.type])"
              :values="metrics.byType.map((row) => row.minutes)"
              :format="formatMinutes"
              :steps="minuteSteps"
            />
            <ul class="list">
              <li v-for="row in metrics.byType" :key="row.type" class="list-item">
                <span>{{ SESSION_TYPE_LABELS[row.type] }}</span>
                <strong>{{ formatMinutes(row.minutes) }}</strong>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section class="card card--stacked" aria-labelledby="painel-aproveitamento">
        <h2 id="painel-aproveitamento" class="card__title">Aproveitamento por Disciplina</h2>
        <p class="card__subtitle">
          Todo o período, do pior para o melhor. Abaixo de {{ MIN_QUESTIONS }} questões respondidas,
          aparece "sem dados".
        </p>
        <p v-if="metrics.accuracy.length === 0">Este Plano ainda não tem Disciplinas.</p>
        <BarChart
          v-if="ranked.length > 0"
          horizontal
          :max="100"
          :labels="ranked.map((row) => nameOf(row.subjectId))"
          :values="ranked.map((row) => (row.ratio ?? 0) * 100)"
          :format="percent"
        />
        <ol class="list">
          <li v-for="row in metrics.accuracy" :key="row.subjectId" class="list-item">
            <div class="list-item__info">
              <p class="item-title">{{ nameOf(row.subjectId) }}</p>
              <p class="muted-text small-text">
                {{
                  row.ratio !== null
                    ? `${row.correct} de ${row.answered} questões`
                    : row.answered > 0
                      ? `${plural(row.answered, 'questão respondida', 'questões respondidas')} de ${MIN_QUESTIONS} necessárias`
                      : 'Nenhuma questão respondida'
                }}
              </p>
            </div>
            <strong v-if="row.ratio !== null">{{ formatAccuracy(row) }}</strong>
            <span v-else class="badge">{{ formatAccuracy(row) }}</span>
          </li>
        </ol>
      </section>
    </template>
  </section>
</template>


<style scoped>
.dashboard-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
  gap: var(--space-4);
  margin: 0 0 var(--space-4);
}

.dashboard-stat dt {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 600;
}

.dashboard-stat dd {
  margin: var(--space-1) 0 0;
  font-size: var(--text-sm);
}

.dashboard-stat .dashboard-stat__value {
  font-size: 2rem;
  font-weight: 650;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.dashboard-stat .progress {
  margin-top: var(--space-3);
}

.dashboard-stat__late {
  color: var(--color-danger);
  font-weight: 600;
}

.distribution-head {
  margin-bottom: var(--space-4);
}

.distribution-head .card__title,
.distribution-head .choice-group {
  margin: 0;
}

.dashboard-subtitle {
  margin: 0;
  font-size: var(--text-base);
}
</style>
