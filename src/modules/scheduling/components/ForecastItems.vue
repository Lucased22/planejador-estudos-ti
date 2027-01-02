<script setup lang="ts">
import AppIcon, { type IconName } from '@/shared/AppIcon.vue';
import type { forecastForPlan } from '../services/forecast';

type Item = NonNullable<ReturnType<typeof forecastForPlan>>['days'][number]['items'][number];

defineProps<{ items: Item[]; names: Map<string, string> }>();

const KINDS: Record<Item['kind'], { label: string; icon: IconName }> = {
  review: { label: 'Revisão', icon: 'review' },
  block: { label: 'Bloco', icon: 'block' },
  questions: { label: 'Período de questões', icon: 'question' },
};
</script>

<template>
  <ul class="list forecast-items">
    <li v-for="(item, index) in items" :key="index" :class="`forecast-item--${item.kind}`">
      <span class="forecast-item__icon"><AppIcon :name="KINDS[item.kind].icon" :size="16" /></span>
      <div class="forecast-item__text">
        <span class="forecast-item__kind">{{ KINDS[item.kind].label }}</span>
        <span>{{ item.kind === 'review' ? item.review.label : names.get(item.subjectId) }}</span>
      </div>
      <span class="forecast-item__time muted-text numeric">{{ item.minutes }} min</span>
    </li>
  </ul>
</template>

<style scoped>
.forecast-items {
  display: grid;
  gap: var(--space-2);
}

li {
  --kind: var(--color-link);
  --kind-bg: var(--color-primary-bg);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--color-bg);
}

.forecast-item--review {
  --kind: var(--color-warning);
  --kind-bg: var(--color-warning-bg);
}

.forecast-item--questions {
  --kind: var(--color-success);
  --kind-bg: var(--color-success-bg);
}

.forecast-item__icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius);
  background: var(--kind-bg);
  color: var(--kind);
}

.forecast-item__text {
  flex: 1;
  min-width: 0;
  display: grid;
  overflow-wrap: anywhere;
}

.forecast-item__kind {
  color: var(--kind);
  font-size: var(--text-xs);
  font-weight: 600;
}

.forecast-item__time {
  font-size: var(--text-sm);
  white-space: nowrap;
}
</style>
