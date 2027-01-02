<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { Subject } from '@/modules/subjects/types';
import type { SubjectChangePreview } from '../types';
import ForecastPreview from './ForecastPreview.vue';

const props = defineProps<{
  preview: SubjectChangePreview;
  subjects: Subject[];
  saving: boolean;
}>();
defineEmits<{ confirm: []; cancel: [] }>();

const showForecast = ref(false);
const heading = ref<HTMLElement | null>(null);
onMounted(() => heading.value?.focus());

const changed = computed(() =>
  props.subjects.map((s) => (s.id === props.preview.subject.id ? { ...s, ...props.preview.subject } : s)),
);
const names = computed(() => new Map(changed.value.map((s) => [s.id, s.name])));
const rows = computed(() => {
  const byId = new Map(props.preview.comparison.map((row) => [row.subjectId, row]));
  return changed.value.flatMap((s) => byId.get(s.id) ?? []);
});
const titleId = computed(() => `recalculo-${props.preview.subject.id}`);
</script>

<template>
  <section class="recalculation confirm confirm--neutral" :aria-labelledby="titleId">
    <h3 :id="titleId" ref="heading" class="section__title" tabindex="-1">
      Recalcular a Volta {{ preview.roundNumber }}
    </h3>
    <p class="muted-text">
      Blocos pendentes antes e depois da mudança em {{ preview.subject.name }}. Sessões e Blocos
      concluídos não mudam.
    </p>
    <p v-if="rows.every((row) => row.before === row.after)" class="field__hint">
      A quantidade de Blocos de cada Disciplina continua a mesma.
    </p>
    <table class="comparison">
      <thead>
        <tr>
          <th scope="col">Blocos por Disciplina</th>
          <th scope="col">Antes</th>
          <th scope="col">Depois</th>
          <th scope="col">Diferença</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.subjectId" :class="{ 'is-same': row.before === row.after }">
          <th scope="row">{{ names.get(row.subjectId) }}</th>
          <td class="muted-text">{{ row.before }}</td>
          <td><strong>{{ row.after }}</strong></td>
          <td>
            <span v-if="row.after > row.before" class="badge badge--success">
              +{{ row.after - row.before }}
            </span>
            <span v-else-if="row.after < row.before" class="badge badge--warning">
              −{{ row.before - row.after }}
            </span>
            <span v-else class="muted-text">0</span>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="preview.keptCount > 0" class="field__hint">
      {{
        preview.keptCount === 1
          ? '1 Bloco já iniciado continua como está.'
          : `${preview.keptCount} Blocos já iniciados continuam como estão.`
      }}
    </p>
    <details
      class="disclosure"
      @toggle="showForecast = ($event.target as HTMLDetailsElement).open"
    >
      <summary>Ver nova Previsão</summary>
      <ForecastPreview v-if="showForecast" :plan-id="preview.planId" :schedule="preview.schedule" :subjects="changed" />
    </details>
    <div class="actions-row">
      <button type="button" class="button button--primary" :disabled="saving" @click="$emit('confirm')">
        Confirmar e recalcular
      </button>
      <button type="button" class="button button--secondary" :disabled="saving" @click="$emit('cancel')">
        Cancelar
      </button>
    </div>
  </section>
</template>

<style scoped>
.recalculation {
  display: grid;
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.recalculation > * {
  margin: 0;
  min-width: 0;
}

.comparison {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

th,
td {
  padding: var(--space-2) var(--space-1);
  border-bottom: 1px solid var(--color-border);
  text-align: right;
}

th:first-child {
  width: 100%;
  text-align: left;
  overflow-wrap: break-word;
}

thead th,
.is-same {
  color: var(--color-text-muted);
  font-weight: 500;
}

.is-same strong {
  font-weight: 500;
}
</style>
