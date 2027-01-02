<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';

const authStore = useAuthStore();
const router = useRouter();
const signOutError = ref<string | null>(null);

watch(
  () => authStore.isAuthenticated,
  async (authenticated) => {
    if (!authenticated && router.currentRoute.value.meta.requiresAuth) {
      await router.push({ name: 'login' });
    }
  },
);

async function handleSignOut() {
  signOutError.value = null;
  try {
    await authStore.signOut();
    await router.push({ name: 'login' });
  } catch (err) {
    signOutError.value = err instanceof Error ? err.message : 'Não foi possível sair da conta.';
  }
}
</script>

<template>
  <a href="#conteudo-principal" class="skip-link">Pular para o conteúdo principal</a>

  <header v-if="authStore.isAuthenticated" class="app-header">
    <div class="app-header__inner">
      <RouterLink to="/" class="app-brand">Planejador de Estudos TI</RouterLink>
      <nav class="app-nav" aria-label="Navegação principal">
        <RouterLink to="/" class="app-nav__link">Início</RouterLink>
        <RouterLink to="/painel" class="app-nav__link">Painel</RouterLink>
        <RouterLink
          to="/planos"
          class="app-nav__link"
          :class="{ 'router-link-active': router.currentRoute.value.path.startsWith('/planos') }"
        >
          Planos
        </RouterLink>
        <RouterLink
          to="/perfil"
          class="app-nav__link"
          :class="{ 'router-link-active': router.currentRoute.value.path.startsWith('/perfil') }"
        >
          Perfil
        </RouterLink>
        <button
          type="button"
          class="button button--secondary"
          :disabled="authStore.loading"
          @click="handleSignOut"
        >
          Sair
        </button>
      </nav>
    </div>
  </header>

  <main id="conteudo-principal" class="page-container">
    <div v-if="authStore.sessionError" class="alert alert--error" role="alert">
      <span>{{ authStore.sessionError }}</span>
      <button
        type="button"
        class="button button--secondary"
        :disabled="authStore.loading"
        @click="authStore.retryInitialize"
      >
        Tentar novamente
      </button>
    </div>
    <div v-if="signOutError" class="alert alert--error" role="alert">
      <span>{{ signOutError }}</span>
      <button type="button" class="button button--secondary" @click="handleSignOut">
        Tentar novamente
      </button>
    </div>
    <RouterView :key="router.currentRoute.value.path" />
  </main>
</template>
