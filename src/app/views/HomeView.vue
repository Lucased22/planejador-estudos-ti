<script setup lang="ts">
import { useAuthStore } from '@/app/stores/useAuthStore';

const authStore = useAuthStore();
</script>

<template>
  <section class="card" aria-labelledby="titulo-inicio">
    <h1 id="titulo-inicio" class="card__title">Bem-vindo ao Planejador de Estudos TI</h1>
    <p class="card__subtitle">
      Você entrou como <strong>{{ authStore.user?.email }}</strong>.
    </p>
    <p>
      Fuso horário configurado:
      <strong>{{ authStore.profile?.timezone ?? 'Carregando...' }}</strong>
    </p>
    <div class="actions-row">
      <RouterLink to="/perfil" class="button button--secondary">Configurar perfil e fuso</RouterLink>
    </div>
  </section>
</template>
