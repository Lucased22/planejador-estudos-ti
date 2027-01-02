<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';
import AppNavigation from '@/app/components/AppNavigation.vue';
import PlanTabs from '@/app/components/PlanTabs.vue';
import { usePlanNavStore } from '@/modules/plans/stores/usePlanNavStore';
import ErrorAlert from '@/shared/ErrorAlert.vue';

const authStore = useAuthStore();
const planNav = usePlanNavStore();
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

watch(
  [() => authStore.isAuthenticated, () => router.currentRoute.value.path],
  ([authenticated]) => {
    if (authenticated) void planNav.refresh();
    else planNav.reset();
  },
  { immediate: true },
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
  <div class="app-shell" :class="authStore.isAuthenticated ? 'app-shell--auth' : 'app-shell--guest'">
    <a href="#conteudo-principal" class="skip-link">Pular para o conteúdo principal</a>

    <AppNavigation
      v-if="authStore.isAuthenticated"
      :busy="authStore.loading"
      @sign-out="handleSignOut"
    />

    <main id="conteudo-principal" class="page-container" tabindex="-1">
      <ErrorAlert
        v-if="authStore.sessionError"
        :message="authStore.sessionError"
        :retry="authStore.retryInitialize"
      />
      <ErrorAlert v-if="signOutError" :message="signOutError" :retry="handleSignOut" />
      <PlanTabs v-if="authStore.isAuthenticated" />
      <RouterView :key="router.currentRoute.value.path" />
    </main>
  </div>
</template>
