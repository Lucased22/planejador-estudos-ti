<script setup lang="ts">
import { ref } from 'vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { getAccountService } from '@/infrastructure/supabase';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
import { errorMessage } from '@/shared/useRemoteData';
import { AccountValidationError } from '../services/account-service';
import { MIN_PASSWORD_LENGTH } from '../services/password-rules';

const authStore = useAuthStore();
const password = ref('');
const confirmation = ref('');
const saving = ref(false);
const saved = ref(false);
const failure = ref<{ message: string; retry?: () => unknown } | null>(null);

async function submit() {
  failure.value = null;
  saving.value = true;
  try {
    await getAccountService().updatePassword(password.value, confirmation.value);
    saved.value = true;
    password.value = confirmation.value = '';
  } catch (err) {
    failure.value = {
      message: errorMessage(err, 'Não foi possível salvar a nova senha.'),
      retry: err instanceof AccountValidationError ? undefined : submit,
    };
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="card auth-card" aria-labelledby="titulo-nova-senha">
    <h1 id="titulo-nova-senha" class="card__title">Nova senha</h1>

    <div v-if="!authStore.isAuthenticated">
      <ErrorAlert message="Este link é inválido ou expirou. Peça um novo link." />
      <RouterLink to="/recuperar-senha" class="button button--primary">Pedir novo link</RouterLink>
    </div>

    <div v-else-if="saved">
      <SaveFeedback :saving="false" success="Senha alterada. Os outros dispositivos foram desconectados." />
      <RouterLink to="/" class="button button--primary">Ir para o Início</RouterLink>
    </div>

    <div v-else>
      <p class="card__subtitle wrap-text">Escolha uma nova senha para {{ authStore.user?.email }}.</p>
      <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
      <SaveFeedback :saving="saving" />
      <form class="form-stack" novalidate @submit.prevent="submit">
        <div class="field">
          <label for="campo-nova-senha" class="field__label">Nova senha</label>
          <input id="campo-nova-senha" v-model="password" type="password" class="input" autocomplete="new-password" aria-describedby="dica-senha" required :disabled="saving" />
          <p id="dica-senha" class="field__hint">Mínimo de {{ MIN_PASSWORD_LENGTH }} caracteres.</p>
        </div>
        <div class="field">
          <label for="campo-confirmar-senha" class="field__label">Confirme a nova senha</label>
          <input id="campo-confirmar-senha" v-model="confirmation" type="password" class="input" autocomplete="new-password" required :disabled="saving" />
        </div>
        <button type="submit" class="button button--primary" :disabled="saving">Salvar nova senha</button>
      </form>
    </div>
  </section>
</template>

<style scoped>
.auth-card {
  width: 100%;
  max-width: 420px;
  margin: 0 auto;
}
</style>
