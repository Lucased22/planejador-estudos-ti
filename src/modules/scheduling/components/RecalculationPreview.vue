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
const plural = (count: number) => `${count} ${count === 1 ? 'Bloco' : 'Blocos'}`;
</script>

<template>
  <section class="recalculation" :aria-labelledby="titleId">
    <h3 :id="titleId" ref="heading" class="model-section__title" tabindex="-1">
      Recalcular a Volta {{ preview.roundNumber }}
    </h3>
    <p class="muted-text">
      Blocos pendentes antes e depois da mudança em {{ preview.subject.name }}. Sessões e Blocos
      concluídos não mudam.
    </p>
    <p v-if="rows.every((row) => row.before === row.after)" class="field__hint">
      A quantidade de Blocos de cada Disciplina continua a mesma.
    </p>
    <ul class="plan-list">
      <li v-for="row in rows" :key="row.subjectId" class="plan-item cycle-share">
        <p class="plan-name plan-item__info">{{ names.get(row.subjectId) }}</p>
        <span>
          <span class="muted-text">Antes: {{ plural(row.before) }}</span>
          · <strong>Depois: {{ plural(row.after) }}</strong>
        </span>
      </li>
    </ul>
    <p v-if="preview.keptCount > 0" class="field__hint">
      {{
        preview.keptCount === 1
          ? '1 Bloco já iniciado continua como está.'
          : `${preview.keptCount} Blocos já iniciados continuam como estão.`
      }}
    </p>
    <details
      class="subject-card__topics"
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
  gap: 0.75rem;
  margin-top: 0.75rem;
}

.recalculation > * {
  margin: 0;
}
</style>
