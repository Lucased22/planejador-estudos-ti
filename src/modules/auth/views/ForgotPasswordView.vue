<script setup lang="ts">
import { ref } from 'vue';
import { getAccountService } from '@/infrastructure/supabase';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
import { errorMessage } from '@/shared/useRemoteData';
import CaptchaWidget from '../components/CaptchaWidget.vue';
import { AccountValidationError } from '../services/account-service';
import { captchaSiteKey } from '../services/auth-features';

const email = ref('');
const captcha = ref('');
const widget = ref<InstanceType<typeof CaptchaWidget> | null>(null);
const sending = ref(false);
const sent = ref(false);
const failure = ref<{ message: string; retry?: () => unknown } | null>(null);

async function submit() {
  failure.value = null;
  sent.value = false;
  if (captchaSiteKey() && !captcha.value) {
    failure.value = { message: 'Conclua a verificação de segurança.' };
    return;
  }
  sending.value = true;
  try {
    await getAccountService().requestPasswordReset(email.value, captcha.value || undefined);
    sent.value = true;
  } catch (err) {
    failure.value = {
      message: errorMessage(err, 'Não foi possível enviar o e-mail.'),
      retry: err instanceof AccountValidationError ? undefined : submit,
    };
  } finally {
    sending.value = false;
    widget.value?.reset();
  }
}
</script>

<template>
  <section class="card auth-card" aria-labelledby="titulo-recuperar">
    <h1 id="titulo-recuperar" class="card__title">Recuperar senha</h1>
    <p class="card__subtitle">Informe o e-mail da conta para receber um link de nova senha.</p>
    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <SaveFeedback
      :saving="false"
      :success="sent ? 'Se houver uma conta com este e-mail, você receberá um link em instantes.' : null"
    />
    <form class="form-stack" novalidate @submit.prevent="submit">
      <div class="field">
        <label for="campo-email" class="field__label">E-mail</label>
        <input id="campo-email" v-model="email" type="email" class="input" autocomplete="email" required :disabled="sending" />
      </div>
      <CaptchaWidget ref="widget" v-model="captcha" />
      <button type="submit" class="button button--primary" :disabled="sending">
        {{ sending ? 'Enviando...' : 'Enviar link' }}
      </button>
      <RouterLink to="/entrar" class="button button--ghost">Voltar para o login</RouterLink>
    </form>
  </section>
</template>

<style scoped>
.auth-card {
  width: 100%;
  max-width: 420px;
  margin: 0 auto;
}
</style>
