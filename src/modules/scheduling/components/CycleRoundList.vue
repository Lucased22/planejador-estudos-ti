<script setup lang="ts">
import { computed } from 'vue';
import type { Subject } from '@/modules/subjects/types';
import { formatMinutes, priorityOf } from '../services/cycle-rules';
import type { PlannedBlock } from '../types';

const props = defineProps<{ blocks: PlannedBlock[]; subjects: Subject[]; showPriority?: boolean; hideOrder?: boolean }>();

const names = computed(() => new Map(props.subjects.map((s) => [s.id, s.name])));
const total = computed(() => props.blocks.reduce((sum, block) => sum + block.minutes, 0));
const distribution = computed(() =>
  props.subjects
    .map((subject) => ({
      subject,
      count: props.blocks.filter((block) => block.subjectId === subject.id).length,
    }))
    .filter(({ count }) => count > 0),
);
const largest = computed(() => Math.max(1, ...distribution.value.map((d) => d.count)));
const plural = (count: number) => `${count} ${count === 1 ? 'Bloco' : 'Blocos'}`;
</script>

<template>
  <p class="card__subtitle">{{ plural(blocks.length) }}, {{ formatMinutes(total) }} no total.</p>
  <ul class="list distribution">
    <li v-for="{ subject, count } in distribution" :key="subject.id">
      <div class="distribution__row">
        <span class="wrap-text">
          {{ subject.name }}
          <span v-if="showPriority" class="muted-text small-text">· Prioridade {{ priorityOf(subject) }}</span>
        </span>
        <strong>{{ plural(count) }}</strong>
      </div>
      <div class="progress" aria-hidden="true">
        <span :style="{ width: `${(count / largest) * 100}%` }"></span>
      </div>
    </li>
  </ul>
  <details v-if="!hideOrder" class="disclosure">
    <summary>Ver ordem dos Blocos</summary>
    <ol class="numbered-list">
      <li v-for="(block, index) in blocks" :key="index">
        {{ names.get(block.subjectId) }}
        <span class="muted-text">· {{ block.minutes }} min</span>
      </li>
    </ol>
  </details>
</template>

<style scoped>
.distribution {
  display: grid;
  gap: var(--space-3) var(--space-8);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
  margin-bottom: var(--space-3);
}

.distribution__row {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-1);
  font-size: var(--text-sm);
}

.distribution__row strong {
  white-space: nowrap;
}
</style>
