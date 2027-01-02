<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { getAccountService, getExportService } from '@/infrastructure/supabase';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
import { downloadJson } from '@/shared/download-json';
import { errorMessage } from '@/shared/useRemoteData';
import { useCurrentDay } from '../composables/useCurrentDay';
import { AccountValidationError, DELETE_CONFIRMATION } from '../services/account-service';
import { captchaSiteKey } from '../services/auth-features';
import CaptchaWidget from './CaptchaWidget.vue';

const authStore = useAuthStore();
const router = useRouter();
const currentDay = useCurrentDay();

const open = ref(false);
const password = ref('');
const confirmation = ref('');
const captcha = ref('');
const widget = ref<InstanceType<typeof CaptchaWidget> | null>(null);
const field = ref<HTMLInputElement | null>(null);
const busy = ref(false);
const exporting = ref(false);
const exported = ref(false);
const failure = ref<{ message: string; retry?: () => unknown } | null>(null);

async function start() {
  open.value = true;
  await nextTick();
  field.value?.focus();
}

function cancel() {
  open.value = false;
  password.value = confirmation.value = captcha.value = '';
  failure.value = null;
}

async function download() {
  failure.value = null;
  exporting.value = true;
  try {
    downloadJson(await getExportService().exportData(), `planejador-estudos-${currentDay()}.json`);
    exported.value = true;
  } catch (err) {
    failure.value = { message: errorMessage(err, 'Não foi possível exportar os dados.'), retry: download };
  } finally {
    exporting.value = false;
  }
}

async function remove() {
  failure.value = null;
  if (captchaSiteKey() && !captcha.value) {
    failure.value = { message: 'Conclua a verificação de segurança.' };
    return;
  }
  busy.value = true;
  try {
    await getAccountService().deleteAccount(
      { email: authStore.user?.email ?? '', password: password.value, captchaToken: captcha.value || undefined },
      confirmation.value,
    );
    await authStore.signOut().catch(() => undefined);
    await router.push({ name: 'login' });
  } catch (err) {
    failure.value = {
      message: errorMessage(err, 'Não foi possível excluir a conta.'),
      retry: err instanceof AccountValidationError ? undefined : remove,
    };
    widget.value?.reset();
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="card" aria-labelledby="titulo-excluir-conta">
    <h2 id="titulo-excluir-conta" class="card__title">Excluir conta</h2>
    <p class="card__subtitle">
      Apaga definitivamente sua conta e todos os seus Planos, Sessões e Revisões. Não é possível desfazer.
    </p>
    <button v-if="!open" type="button" class="button button--ghost-danger" @click="start">
      Excluir minha conta
    </button>
    <form v-else class="confirm form-stack" aria-label="Confirmar exclusão da conta" novalidate @submit.prevent="remove">
      <div>
        <button type="button" class="button button--secondary" :disabled="exporting || busy" @click="download">
          {{ exporting ? 'Exportando...' : 'Exportar meus dados antes' }}
        </button>
      </div>
      <SaveFeedback :saving="false" :success="exported ? 'Exportação baixada.' : null" />
      <div class="field">
        <label for="campo-senha-exclusao" class="field__label">Sua senha</label>
        <input id="campo-senha-exclusao" ref="field" v-model="password" type="password" class="input" autocomplete="current-password" required :disabled="busy" />
      </div>
      <div class="field">
        <label for="campo-confirma-exclusao" class="field__label">Digite {{ DELETE_CONFIRMATION }} para confirmar</label>
        <input id="campo-confirma-exclusao" v-model="confirmation" type="text" class="input" autocomplete="off" spellcheck="false" required :disabled="busy" />
      </div>
      <CaptchaWidget ref="widget" v-model="captcha" />
      <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
      <div class="actions-row">
        <button type="submit" class="button button--danger" :disabled="busy || !password || confirmation !== DELETE_CONFIRMATION">
          {{ busy ? 'Excluindo...' : 'Excluir definitivamente' }}
        </button>
        <button type="button" class="button button--secondary" :disabled="busy" @click="cancel">Cancelar</button>
      </div>
    </form>
  </section>
</template>
