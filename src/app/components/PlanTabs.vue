<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { usePlanNavStore } from '@/modules/plans/stores/usePlanNavStore';
import { PLAN_SECTIONS, currentPlanSection, planPath } from './plan-sections';

const route = useRoute();
const store = usePlanNavStore();

const plan = computed(() => {
  const current = currentPlanSection(route.path);
  return current ? store.plans.find((item) => item.id === current.planId) : undefined;
});
const sections = computed(() =>
  PLAN_SECTIONS.filter((item) => !item.activeOnly || plan.value?.isActive),
);
</script>

<template>
  <nav v-if="plan" class="plan-tabs" aria-label="Seções do Plano">
    <RouterLink
      v-for="section in sections"
      :key="section.path"
      :to="planPath(plan.id, section.path)"
    >
      {{ section.label }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.plan-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-bottom: var(--space-6);
  border-bottom: 1px solid var(--color-border);
}

a {
  padding: var(--space-2) var(--space-3);
  margin-bottom: -1px;
  border-bottom: 2px solid transparent;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 600;
  text-decoration: none;
}

a:hover {
  color: var(--color-text);
}

a.router-link-active {
  color: var(--color-link);
  border-bottom-color: var(--color-link);
}
</style>
