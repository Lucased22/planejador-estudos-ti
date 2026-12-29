import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { AuthCredentials, AuthUser, SignUpResult, UserProfile } from '@/modules/auth/types';
import { VersionConflictError } from '@/modules/auth/services/auth-service';
import { getAuthService } from '@/infrastructure/supabase';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null);
  const profile = ref<UserProfile | null>(null);
  const initialized = ref(false);
  const loading = ref(false);
  const errorMessage = ref<string | null>(null);
  const profileError = ref<string | null>(null);

  let unsubscribeAuth: (() => void) | null = null;

  const isAuthenticated = computed(() => user.value !== null);
  const sessionError = computed(() => errorMessage.value ?? profileError.value);

  function subscribeToAuthChanges() {
    if (unsubscribeAuth) {
      return;
    }

    unsubscribeAuth = getAuthService().onAuthStateChange(async (nextUser) => {
      user.value = nextUser;
      if (!nextUser) {
        profile.value = null;
        profileError.value = null;
        errorMessage.value = null;
        return;
      }

      try {
        profile.value = await getAuthService().ensureProfile(nextUser.id);
        profileError.value = null;
      } catch (err) {
        profileError.value =
          err instanceof Error ? err.message : 'Não foi possível carregar o perfil do usuário.';
      }
    });
  }

  async function loadSession() {
    loading.value = true;
    errorMessage.value = null;
    profileError.value = null;

    try {
      subscribeToAuthChanges();
      const session = await getAuthService().getSessionWithProfile();
      user.value = session.user;
      profile.value = session.profile;
      profileError.value = session.profileError;
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Erro ao carregar a sessão.';
    } finally {
      initialized.value = true;
      loading.value = false;
    }
  }

  async function initialize() {
    if (initialized.value) {
      return;
    }

    await loadSession();
  }

  async function retryInitialize() {
    await loadSession();
  }

  async function signIn(credentials: AuthCredentials) {
    loading.value = true;
    errorMessage.value = null;
    profileError.value = null;
    try {
      const result = await getAuthService().signIn(credentials);
      user.value = result.user;
      profile.value = result.profile;
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Não foi possível entrar.';
      throw err;
    } finally {
      loading.value = false;
    }
  }

  async function signUp(credentials: AuthCredentials): Promise<SignUpResult> {
    loading.value = true;
    errorMessage.value = null;
    profileError.value = null;
    try {
      const result = await getAuthService().signUp(credentials);
      if (result.status === 'authenticated') {
        user.value = result.user;
        profile.value = result.profile;
      }
      return result;
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Não foi possível criar a conta.';
      throw err;
    } finally {
      loading.value = false;
    }
  }

  async function signOut() {
    loading.value = true;
    errorMessage.value = null;
    try {
      await getAuthService().signOut();
      user.value = null;
      profile.value = null;
      profileError.value = null;
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Não foi possível sair.';
      throw err;
    } finally {
      loading.value = false;
    }
  }

  async function updateTimezone(timezone: string) {
    if (!user.value || !profile.value) {
      throw new Error('Sessão não encontrada.');
    }

    loading.value = true;
    errorMessage.value = null;
    try {
      profile.value = await getAuthService().updateTimezone(
        user.value.id,
        timezone,
        profile.value.version,
      );
    } catch (err) {
      if (err instanceof VersionConflictError) {
        profile.value = await getAuthService().ensureProfile(user.value.id);
      }
      errorMessage.value = err instanceof Error ? err.message : 'Não foi possível salvar o fuso horário.';
      throw err;
    } finally {
      loading.value = false;
    }
  }

  return {
    user,
    profile,
    initialized,
    loading,
    errorMessage,
    profileError,
    sessionError,
    isAuthenticated,
    initialize,
    retryInitialize,
    signIn,
    signUp,
    signOut,
    updateTimezone,
  };
});
