<script setup lang="ts">
import ErrorAlert from './ErrorAlert.vue';

withDefaults(defineProps<{ loaded: boolean; error: string | null; loadingText?: string }>(), {
  loadingText: 'Carregando Planos...',
});
const emit = defineEmits<{ retry: [] }>();
</script>

<template>
  <ErrorAlert v-if="error" :message="error" :retry="() => emit('retry')" />
  <p v-else-if="!loaded" class="muted-text" role="status">{{ loadingText }}</p>
</template>
