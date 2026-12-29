<script setup lang="ts">
import { ref } from 'vue';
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
  if (password.value.length < 6) {
    localError.value = 'A senha deve ter pelo menos 6 caracteres.';
    return;
  }

  try {
    if (mode.value === 'signin') {
      await authStore.signIn({ email: trimmedEmail, password: password.value });
    } else {
      const result = await authStore.signUp({ email: trimmedEmail, password: password.value });
      if (result.status === 'confirmation_required') {
        confirmationMessage.value =
          'Conta criada. Confirme o e-mail enviado para entrar e acessar seu perfil.';
        return;
      }
    }
    await router.push({ name: 'home' });
  } catch (err) {
    localError.value =
      err instanceof Error ? err.message : 'Não foi possível concluir a operação. Tente novamente.';
  }
}
</script>

<template>
  <section class="card card--narrow" aria-labelledby="titulo-autenticacao">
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

    <div v-if="localError" class="alert alert--error" role="alert">
      <span>{{ localError }}</span>
      <button type="button" class="button button--secondary" @click="submitForm">
        Tentar novamente
      </button>
    </div>

    <div v-if="confirmationMessage" class="alert alert--success" role="status">
      <span>{{ confirmationMessage }}</span>
    </div>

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
          minlength="6"
          required
          :disabled="authStore.loading"
        />
        <p class="field__hint">Mínimo de 6 caracteres.</p>
      </div>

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

    <p class="muted-text" style="margin-top: 1.25rem; margin-bottom: 0">
      <button
        type="button"
        class="button button--secondary"
        style="width: 100%"
        :disabled="authStore.loading"
        @click="toggleMode"
      >
        {{
          mode === 'signin'
            ? 'Não tem conta? Criar conta'
            : 'Já tem conta? Entrar'
        }}
      </button>
    </p>
  </section>
</template>
