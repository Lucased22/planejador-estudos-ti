<script setup lang="ts">
import DeleteAccountCard from '../components/DeleteAccountCard.vue';
import AccountSecurityCard from '../components/AccountSecurityCard.vue';
import AppIcon from '@/shared/AppIcon.vue';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import PageHeader from '@/shared/PageHeader.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
import ThemeSwitcher from '@/shared/ThemeSwitcher.vue';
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
  <div class="page--medium">
    <PageHeader title-id="titulo-perfil" title="Perfil" />
    <div class="stack">
      <section class="card" aria-labelledby="titulo-conta">
        <h2 id="titulo-conta" class="card__title">Conta</h2>
        <div class="account">
          <span class="account__avatar"><AppIcon name="user" /></span>
          <p class="wrap-text">
            <span class="muted-text small-text">Conta conectada</span>
            <strong>{{ authStore.user?.email }}</strong>
          </p>
        </div>
      </section>

      <section class="card" aria-labelledby="titulo-fuso">
        <h2 id="titulo-fuso" class="card__title">Fuso horário</h2>
        <ErrorAlert v-if="conflictMessage" :message="conflictMessage" />
        <ErrorAlert v-else-if="feedbackError" :message="feedbackError" :retry="saveTimezone" />
        <SaveFeedback :saving="false" :success="feedbackSuccess" />

        <form class="form-stack" @submit.prevent="saveTimezone">
          <div class="field">
            <label for="campo-fuso" class="field__label">Fuso usado no aplicativo</label>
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
      <section class="card" aria-labelledby="titulo-aparencia">
        <h2 id="titulo-aparencia" class="card__title">Aparência</h2>
        <p class="card__subtitle">O tema fica salvo neste navegador.</p>
        <ThemeSwitcher class="appearance" />
      </section>

      <section class="card" aria-labelledby="titulo-dados">
        <h2 id="titulo-dados" class="card__title">Seus dados</h2>
        <p class="card__subtitle">Baixe uma cópia de todos os seus Planos ou restaure uma Exportação.</p>
        <a href="/perfil/dados" class="button button--secondary" @click.prevent="$router.push('/perfil/dados')">
          <AppIcon name="database" :size="16" />Exportação e restauração
        </a>
      </section>

      <AccountSecurityCard />
      <DeleteAccountCard />
    </div>
  </div>
</template>

<style scoped>
.account {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.account p {
  display: grid;
  min-width: 0;
  margin: 0;
}

.account__avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-full);
  background: var(--color-primary-bg);
  color: var(--color-link);
}

.appearance {
  max-width: 26rem;
}
</style>
