import { computed, onMounted, onUnmounted, ref } from 'vue';
import { getPlanService } from '@/infrastructure/supabase';
import type { Plan } from '../types';

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export interface SaveFailure {
  message: string;
  retry?: () => Promise<void>;
}

export function usePlans() {
  const plans = ref<Plan[]>([]);
  const loaded = ref(false);
  const loadError = ref<string | null>(null);
  const activePlan = computed(() => plans.value.find((plan) => plan.isActive) ?? null);
  let latestRequest = 0;

  /** Devolve a lista carregada, ou null se a carga falhou. */
  async function reload(): Promise<Plan[] | null> {
    const request = ++latestRequest;
    loadError.value = null;
    try {
      const next = await getPlanService().list();
      if (request === latestRequest) {
        plans.value = next;
        loaded.value = true;
      }
      return next;
    } catch (err) {
      if (request === latestRequest) {
        loadError.value = errorMessage(err, 'Não foi possível carregar os Planos.');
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

  return { plans, activePlan, loaded, loadError, reload };
}
