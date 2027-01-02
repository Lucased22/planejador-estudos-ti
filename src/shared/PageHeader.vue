<script setup lang="ts">
import { ref } from 'vue';

defineProps<{ titleId: string; title: string; subtitle?: string | null }>();
const heading = ref<HTMLElement | null>(null);
defineExpose({ focus: () => heading.value?.focus() });
</script>

<template>
  <header class="page-header">
    <div class="page-header__text">
      <h1 :id="titleId" ref="heading" tabindex="-1">{{ title }}</h1>
      <p v-if="subtitle || $slots.subtitle" class="muted-text">
        <slot name="subtitle">{{ subtitle }}</slot>
      </p>
    </div>
    <div v-if="$slots.default" class="actions-row"><slot /></div>
  </header>
</template>

<style scoped>
.page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-6);
}

.page-header__text {
  flex: 1 1 16rem;
  min-width: 0;
  overflow-wrap: anywhere;
}

h1 {
  margin: 0;
  font-size: var(--text-2xl);
  letter-spacing: -0.02em;
}

p {
  margin: var(--space-1) 0 0;
}
</style>
