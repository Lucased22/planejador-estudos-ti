<script setup lang="ts">
import AppIcon from './AppIcon.vue';

defineProps<{ message: string; retry?: () => unknown }>();
</script>

<template>
  <div class="alert alert--error feedback" role="alert">
    <AppIcon name="alert" />
    <span class="error-alert__message">{{ message }}</span>
    <button
      v-if="retry"
      type="button"
      class="button button--secondary button--sm"
      @click="retry()"
    >
      Tentar novamente
    </button>
  </div>
</template>

<style scoped>
.error-alert__message {
  flex: 1 1 12rem;
}
</style>
