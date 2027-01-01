<script setup lang="ts">
defineProps<{ message: string; retry?: () => unknown }>();
</script>

<template>
  <div class="alert alert--error plans-feedback" role="alert">
    <span>{{ message }}</span>
    <button v-if="retry" type="button" class="button button--secondary" @click="retry()">
      Tentar novamente
    </button>
  </div>
</template>
