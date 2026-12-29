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
  const conflictRemoteTimezone = ref<string | null>(null);

  let unsubscribeAuth: (() => void) | null = null;
  let sessionGeneration = 0;

  const isAuthenticated = computed(() => user.value !== null);
  const sessionError = computed(() => errorMessage.value ?? profileError.value);

  function beginSessionChange() {
    sessionGeneration += 1;
    return sessionGeneration;
  }

  function isCurrentGeneration(generation: number, expectedUserId?: string) {
    if (generation !== sessionGeneration) {
      return false;
    }
    if (expectedUserId && user.value?.id !== expectedUserId) {
      return false;
    }
    return true;
  }

  function subscribeToAuthChanges() {
    if (unsubscribeAuth) {
      return;
    }

    unsubscribeAuth = getAuthService().onAuthStateChange(async (nextUser) => {
      const generation = sessionGeneration;
      user.value = nextUser;
      if (!nextUser) {
        profile.value = null;
        profileError.value = null;
        errorMessage.value = null;
        conflictRemoteTimezone.value = null;
        return;
      }

      try {
        const nextProfile = await getAuthService().ensureProfile(nextUser.id);
        if (!isCurrentGeneration(generation, nextUser.id)) {
          return;
        }
        profile.value = nextProfile;
        profileError.value = null;
      } catch (err) {
        if (!isCurrentGeneration(generation, nextUser.id)) {
          return;
        }
        profileError.value =
          err instanceof Error ? err.message : 'Não foi possível carregar o perfil do usuário.';
      }
    });
  }

  async function loadSession() {
    const generation = sessionGeneration;
    loading.value = true;
    errorMessage.value = null;
    profileError.value = null;

    try {
      subscribeToAuthChanges();
      const session = await getAuthService().getSessionWithProfile();
      if (!isCurrentGeneration(generation)) {
        return;
      }
      user.value = session.user;
      profile.value = session.profile;
      profileError.value = session.profileError;
    } catch (err) {
      if (!isCurrentGeneration(generation)) {
        return;
      }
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
    const generation = beginSessionChange();
    loading.value = true;
    errorMessage.value = null;
    profileError.value = null;
    try {
      const result = await getAuthService().signIn(credentials);
      if (!isCurrentGeneration(generation)) {
        return;
      }
      user.value = result.user;
      profile.value = result.profile;
    } catch (err) {
      if (!isCurrentGeneration(generation)) {
        throw err;
      }
      errorMessage.value = err instanceof Error ? err.message : 'Não foi possível entrar.';
      throw err;
    } finally {
      loading.value = false;
    }
  }

  async function signUp(credentials: AuthCredentials): Promise<SignUpResult> {
    const generation = beginSessionChange();
    loading.value = true;
    errorMessage.value = null;
    profileError.value = null;
    try {
      const result = await getAuthService().signUp(credentials);
      if (!isCurrentGeneration(generation)) {
        return result;
      }
      if (result.status === 'authenticated') {
        user.value = result.user;
        profile.value = result.profile;
      }
      return result;
    } catch (err) {
      if (isCurrentGeneration(generation)) {
        errorMessage.value = err instanceof Error ? err.message : 'Não foi possível criar a conta.';
      }
      throw err;
    } finally {
      loading.value = false;
    }
  }

  async function signOut() {
    beginSessionChange();
    loading.value = true;
    errorMessage.value = null;
    try {
      await getAuthService().signOut();
      user.value = null;
      profile.value = null;
      profileError.value = null;
      conflictRemoteTimezone.value = null;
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

    const generation = sessionGeneration;
    const userId = user.value.id;
    const expectedVersion = profile.value.version;

    loading.value = true;
    errorMessage.value = null;
    conflictRemoteTimezone.value = null;
    try {
      const updated = await getAuthService().updateTimezone(userId, timezone, expectedVersion);
      if (!isCurrentGeneration(generation, userId)) {
        return;
      }
      profile.value = updated;
      conflictRemoteTimezone.value = null;
    } catch (err) {
      if (!isCurrentGeneration(generation, userId)) {
        throw err;
      }
      if (err instanceof VersionConflictError) {
        const reloaded = await getAuthService().ensureProfile(userId);
        if (isCurrentGeneration(generation, userId)) {
          profile.value = reloaded;
          conflictRemoteTimezone.value = reloaded.timezone;
        }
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
    conflictRemoteTimezone,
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
