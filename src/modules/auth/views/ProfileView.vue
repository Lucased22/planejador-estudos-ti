<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { detectBrowserTimezone, getAvailableTimezones } from '@/modules/auth/services/timezone';

const authStore = useAuthStore();

const selectedTimezone = ref(authStore.profile?.timezone ?? detectBrowserTimezone());
const feedbackSuccess = ref<string | null>(null);
const feedbackError = ref<string | null>(null);

watch(
  () => authStore.profile?.timezone,
  (nextTimezone) => {
    if (nextTimezone && !authStore.conflictRemoteTimezone) {
      selectedTimezone.value = nextTimezone;
    }
  },
);

const availableTimezones = computed(() => getAvailableTimezones(selectedTimezone.value));
const conflictMessage = computed(() => {
  if (!authStore.conflictRemoteTimezone) {
    return null;
  }
  return `Este perfil foi alterado em outro dispositivo. O fuso atual é ${authStore.conflictRemoteTimezone}. Confirme novamente para salvar o fuso escolhido.`;
});

function useBrowserTimezone() {
  selectedTimezone.value = detectBrowserTimezone();
  feedbackSuccess.value = null;
  feedbackError.value = null;
}

async function saveTimezone() {
  feedbackSuccess.value = null;
  feedbackError.value = null;

  try {
    await authStore.updateTimezone(selectedTimezone.value);
    feedbackSuccess.value = 'Fuso horário salvo com sucesso.';
  } catch (err) {
    feedbackError.value =
      err instanceof Error ? err.message : 'Não foi possível salvar o fuso horário.';
  }
}
</script>

<template>
  <section class="card card--narrow" aria-labelledby="titulo-perfil">
    <h1 id="titulo-perfil" class="card__title">Perfil</h1>
    <p class="card__subtitle">
      Conta conectada: <strong>{{ authStore.user?.email }}</strong>
    </p>

    <div v-if="conflictMessage" class="alert alert--error" role="alert">
      <span>{{ conflictMessage }}</span>
    </div>

    <div v-else-if="feedbackError" class="alert alert--error" role="alert">
      <span>{{ feedbackError }}</span>
      <button type="button" class="button button--secondary" @click="saveTimezone">
        Tentar novamente
      </button>
    </div>

    <div v-if="feedbackSuccess" class="alert alert--success" role="status">
      <span>{{ feedbackSuccess }}</span>
    </div>

    <form class="form-stack" @submit.prevent="saveTimezone">
      <div class="field">
        <label for="campo-fuso" class="field__label">Fuso horário</label>
        <select
          id="campo-fuso"
          v-model="selectedTimezone"
          class="select"
          :disabled="authStore.loading"
        >
          <option v-for="tz in availableTimezones" :key="tz" :value="tz">
            {{ tz }}
          </option>
        </select>
        <p class="field__hint">
          Usado para definir "hoje", a previsão diária, a sequência de estudos e o vencimento das
          revisões.
        </p>
      </div>

      <div class="actions-row">
        <button type="submit" class="button button--primary" :disabled="authStore.loading">
          {{
            authStore.loading
              ? 'Salvando...'
              : conflictMessage
                ? 'Confirmar e salvar'
                : 'Salvar fuso horário'
          }}
        </button>
        <button
          type="button"
          class="button button--secondary"
          :disabled="authStore.loading"
          @click="useBrowserTimezone"
        >
          Usar fuso do navegador
        </button>
      </div>
    </form>
  </section>
  <section class="card card--narrow card--stacked" aria-labelledby="titulo-dados">
    <h2 id="titulo-dados" class="card__title">Seus dados</h2>
    <p class="card__subtitle">Baixe uma cópia de todos os seus Planos ou restaure uma Exportação.</p>
    <a href="/perfil/dados" class="button button--secondary" @click.prevent="$router.push('/perfil/dados')">
      Exportação e restauração
    </a>
  </section>
</template>
