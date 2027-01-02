<script setup lang="ts">
import AppIcon, { type IconName } from './AppIcon.vue';

withDefaults(defineProps<{ message: string; icon?: IconName; alert?: boolean }>(), {
  icon: 'inbox',
});
</script>

<template>
  <div class="empty-state">
    <span class="empty-state__icon"><AppIcon :name="icon" :size="22" /></span>
    <p :role="alert ? 'alert' : undefined">{{ message }}</p>
    <div v-if="$slots.default" class="actions-row"><slot /></div>
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-8) var(--space-4);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius-lg);
  text-align: center;
}

.empty-state__icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-full);
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
}

p {
  margin: 0;
  max-width: 32rem;
  color: var(--color-text-muted);
}

.actions-row {
  justify-content: center;
}
</style>
