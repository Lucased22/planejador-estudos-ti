<script setup lang="ts">
defineProps<{ loaded: boolean; error: string | null }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <div v-if="error" class="alert alert--error plans-feedback" role="alert">
    <span>{{ error }}</span>
    <button type="button" class="button button--secondary" @click="$emit('retry')">
      Tentar novamente
    </button>
  </div>
  <p v-else-if="!loaded" class="muted-text" role="status">Carregando Planos...</p>
</template>
