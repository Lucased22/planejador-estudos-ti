import { onMounted, onUnmounted, ref, shallowRef } from 'vue';

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export interface SaveFailure {
  message: string;
  retry?: () => Promise<void>;
}

/** Carrega dados ao montar e os recarrega quando o usuário volta à aplicação. */
export function useReloadableList<T>(load: () => Promise<T>, initial: T, fallback: string) {
  const data = shallowRef<T>(initial);
  const loaded = ref(false);
  const loadError = ref<string | null>(null);
  let latestRequest = 0;

  /** Devolve os dados carregados, ou null se a carga falhou. */
  async function reload(): Promise<T | null> {
    const request = ++latestRequest;
    loadError.value = null;
    try {
      const next = await load();
      if (request === latestRequest) {
        data.value = next;
        loaded.value = true;
      }
      return next;
    } catch (err) {
      if (request === latestRequest) {
        loadError.value = errorMessage(err, fallback);
      }
      return null;
    }
  }

  function reloadWhenVisible() {
    if (document.visibilityState === 'visible') {
      void reload();
    }
  }

  onMounted(() => {
    void reload();
    document.addEventListener('visibilitychange', reloadWhenVisible);
    window.addEventListener('focus', reloadWhenVisible);
  });
  onUnmounted(() => {
    latestRequest++;
    document.removeEventListener('visibilitychange', reloadWhenVisible);
    window.removeEventListener('focus', reloadWhenVisible);
  });

  return { data, loaded, loadError, reload };
}
