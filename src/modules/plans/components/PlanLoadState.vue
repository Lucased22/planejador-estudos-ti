<script setup lang="ts">
import PlanError from './PlanError.vue';

defineProps<{ loaded: boolean; error: string | null }>();
const emit = defineEmits<{ retry: [] }>();
</script>

<template>
  <PlanError v-if="error" :message="error" :retry="() => emit('retry')" />
  <p v-else-if="!loaded" class="muted-text" role="status">Carregando Planos...</p>
</template>
