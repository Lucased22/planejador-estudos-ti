<script setup lang="ts">
import ErrorAlert from './ErrorAlert.vue';

withDefaults(defineProps<{ loaded: boolean; error: string | null; loadingText?: string }>(), {
  loadingText: 'Carregando...',
});
const emit = defineEmits<{ retry: [] }>();
</script>

<template>
  <ErrorAlert v-if="error" :message="error" :retry="() => emit('retry')" />
  <p v-else-if="!loaded" class="muted-text load-state" role="status">
    <span class="spinner" aria-hidden="true"></span>{{ loadingText }}
  </p>
</template>

<style scoped>
.load-state {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-2) 0;
  font-size: var(--text-sm);
}
</style>
