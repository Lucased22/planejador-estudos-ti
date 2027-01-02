<script setup lang="ts">
import AppIcon from './AppIcon.vue';

defineProps<{ saving: boolean; success?: string | null }>();
</script>

<template>
  <div v-if="saving" class="alert alert--info feedback" role="status">
    <span class="spinner" aria-hidden="true"></span>
    <span>Salvando...</span>
  </div>
  <div v-else-if="success" class="alert alert--success feedback" role="status">
    <AppIcon name="check" />
    <span>{{ success }}</span>
  </div>
</template>

<style scoped>
.alert {
  justify-content: flex-start;
}

.alert > span:first-child {
  flex: none;
}

.alert > span:last-child {
  flex: 1;
}
</style>
