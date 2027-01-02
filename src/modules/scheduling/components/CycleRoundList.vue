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
const plural = (count: number) => `${count} ${count === 1 ? 'Bloco' : 'Blocos'}`;
</script>

<template>
  <p class="muted-text">{{ plural(blocks.length) }}, {{ formatMinutes(total) }} no total.</p>
  <ul class="plan-list">
    <li v-for="{ subject, count } in distribution" :key="subject.id" class="plan-item cycle-share">
      <div class="plan-item__info">
        <p class="plan-name">{{ subject.name }}</p>
        <p v-if="showPriority" class="muted-text">Prioridade {{ priorityOf(subject) }}</p>
      </div>
      <strong>{{ plural(count) }}</strong>
    </li>
  </ul>
  <details v-if="!hideOrder" class="subject-card__topics">
    <summary>Ver ordem dos Blocos</summary>
    <ol class="topic-list cycle-order">
      <li v-for="(block, index) in blocks" :key="index">
        {{ names.get(block.subjectId) }}
        <span class="muted-text">· {{ block.minutes }} min</span>
      </li>
    </ol>
  </details>
</template>
