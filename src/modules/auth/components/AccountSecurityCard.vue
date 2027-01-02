<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { errorMessage } from '@/shared/useRemoteData';

const authStore = useAuthStore();
const router = useRouter();
const confirming = ref(false);
const busy = ref(false);
const failure = ref<string | null>(null);

async function signOutEverywhere() {
  failure.value = null;
  busy.value = true;
  try {
    await authStore.signOut('global');
    await router.push({ name: 'login' });
  } catch (err) {
    failure.value = errorMessage(err, 'Não foi possível sair da conta.');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="card" aria-labelledby="titulo-seguranca">
    <h2 id="titulo-seguranca" class="card__title">Segurança</h2>
    <p class="card__subtitle">
      Encerre o acesso em todos os navegadores conectados a esta conta, inclusive neste.
    </p>
    <ErrorAlert v-if="failure" :message="failure" :retry="signOutEverywhere" />
    <button v-if="!confirming" type="button" class="button button--secondary" @click="confirming = true">
      Sair de todos os dispositivos
    </button>
    <div v-else class="confirm confirm--neutral" role="group" aria-label="Confirmar saída">
      <p class="confirm__title">Sair de todos os dispositivos?</p>
      <div class="actions-row">
        <button type="button" class="button button--primary" :disabled="busy" @click="signOutEverywhere">
          {{ busy ? 'Saindo...' : 'Confirmar saída' }}
        </button>
        <button type="button" class="button button--ghost" :disabled="busy" @click="confirming = false; failure = null">
          Cancelar
        </button>
      </div>
    </div>
  </section>
</template>
