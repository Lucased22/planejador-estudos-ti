<script setup lang="ts">
import { useAuthStore } from '@/app/stores/useAuthStore';
import ActivePlanCard from '@/modules/plans/components/ActivePlanCard.vue';

const authStore = useAuthStore();
</script>

<template>
  <h1 class="card__title">Bem-vindo ao Planejador de Estudos TI</h1>
  <ActivePlanCard />
  <section class="card card--stacked" aria-label="Sua conta">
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
