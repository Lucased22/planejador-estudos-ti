<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
import { computed, ref } from 'vue';
import CaptchaWidget from '../components/CaptchaWidget.vue';
import { captchaSiteKey, passwordRecoveryEnabled } from '../services/auth-features';
import { MIN_PASSWORD_LENGTH, validateNewPassword } from '../services/password-rules';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/app/stores/useAuthStore';

type AuthMode = 'signin' | 'signup';

const authStore = useAuthStore();
const router = useRouter();

const mode = ref<AuthMode>('signin');
const email = ref('');
const password = ref('');
const localError = ref<string | null>(null);
const confirmationMessage = ref<string | null>(null);
const captcha = ref('');
const widget = ref<InstanceType<typeof CaptchaWidget> | null>(null);
const recovery = passwordRecoveryEnabled();
const isSignUp = computed(() => mode.value === 'signup');

function toggleMode() {
  mode.value = mode.value === 'signin' ? 'signup' : 'signin';
  localError.value = null;
  confirmationMessage.value = null;
}

async function submitForm() {
  localError.value = null;
  confirmationMessage.value = null;

  const trimmedEmail = email.value.trim();
  if (!trimmedEmail) {
    localError.value = 'Informe seu e-mail.';
    return;
  }
  // Contas antigas podem ter senhas mais curtas que o mínimo atual.
  const invalid = isSignUp.value
    ? validateNewPassword(password.value)
    : password.value ? null : 'Informe sua senha.';
  if (invalid) {
    localError.value = invalid;
    return;
  }
  if (captchaSiteKey() && !captcha.value) {
    localError.value = 'Conclua a verificação de segurança.';
    return;
  }
  const credentials = {
    email: trimmedEmail,
    password: password.value,
    ...(captcha.value ? { captchaToken: captcha.value } : {}),
  };

  try {
    if (mode.value === 'signin') {
      await authStore.signIn(credentials);
    } else {
      const result = await authStore.signUp(credentials);
      if (result.status === 'confirmation_required') {
        confirmationMessage.value =
          'Confira seu e-mail. Se o cadastro puder ser concluído, você receberá as instruções para entrar. Se já tiver conta, use a tela de login.';
        return;
      }
    }
    await router.push({ name: 'home' });
  } catch (err) {
    localError.value =
      err instanceof Error ? err.message : 'Não foi possível concluir a operação. Tente novamente.';
  } finally {
    widget.value?.reset();
  }
}
</script>

<template>
  <div class="login">
    <p class="login__brand">
      <span><AppIcon name="book" /></span>Planejador de Estudos TI
    </p>
    <section class="card" aria-labelledby="titulo-autenticacao">
      <h1 id="titulo-autenticacao" class="card__title">
        {{ mode === 'signin' ? 'Entrar na conta' : 'Criar conta' }}
      </h1>
      <p class="card__subtitle">
        {{
          mode === 'signin'
            ? 'Acesse seu plano e suas sessões de estudo em qualquer dispositivo.'
            : 'Crie sua conta pessoal com e-mail e senha.'
        }}
      </p>

      <ErrorAlert v-if="localError" :message="localError" :retry="submitForm" />

      <SaveFeedback :saving="false" :success="confirmationMessage" />

      <form class="form-stack" novalidate @submit.prevent="submitForm">
        <div class="field">
          <label for="campo-email" class="field__label">E-mail</label>
          <input
            id="campo-email"
            v-model="email"
            type="email"
            class="input"
            autocomplete="email"
            required
            :disabled="authStore.loading"
          />
        </div>

        <div class="field">
          <label for="campo-senha" class="field__label">Senha</label>
          <input
            id="campo-senha"
            v-model="password"
            type="password"
            class="input"
            :autocomplete="mode === 'signin' ? 'current-password' : 'new-password'"
            :minlength="isSignUp ? MIN_PASSWORD_LENGTH : undefined"
            :aria-describedby="isSignUp ? 'dica-senha' : undefined"
            required
            :disabled="authStore.loading"
          />
          <p v-if="isSignUp" id="dica-senha" class="field__hint">
            Mínimo de {{ MIN_PASSWORD_LENGTH }} caracteres.
          </p>
        </div>

        <CaptchaWidget ref="widget" v-model="captcha" />

        <button type="submit" class="button button--primary" :disabled="authStore.loading">
          {{
            authStore.loading
              ? mode === 'signin'
                ? 'Entrando...'
                : 'Criando conta...'
              : mode === 'signin'
                ? 'Entrar'
                : 'Criar conta'
          }}
        </button>
      </form>

      <RouterLink v-if="recovery && !isSignUp" to="/recuperar-senha" class="login__forgot">
        Esqueci minha senha
      </RouterLink>

      <div class="login__switch">
        <button
          type="button"
          class="button button--secondary button--block"
          :disabled="authStore.loading"
          @click="toggleMode"
        >
          {{
            mode === 'signin'
              ? 'Não tem conta? Criar conta'
              : 'Já tem conta? Entrar'
          }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.login {
  width: 100%;
  max-width: 420px;
  margin: 0 auto;
}

.login__brand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  margin: 0 0 var(--space-6);
  font-weight: 700;
}

.login__brand span {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.card__title {
  margin-bottom: var(--space-2);
  font-size: var(--text-xl);
}

.login__forgot {
  display: block;
  margin-top: var(--space-4);
  text-align: center;
}

.login__switch {
  margin-top: var(--space-5);
  padding-top: var(--space-5);
  border-top: 1px solid var(--color-border);
}
</style>
