import { computed, onMounted, onUnmounted, ref } from 'vue';
import { getPlanService } from '@/infrastructure/supabase';
import type { Plan } from '../types';

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function usePlans() {
  const plans = ref<Plan[]>([]);
  const loaded = ref(false);
  const loadError = ref<string | null>(null);
  const activePlan = computed(() => plans.value.find((plan) => plan.isActive) ?? null);
  let latestRequest = 0;

  async function reload() {
    const request = ++latestRequest;
    loadError.value = null;
    try {
      const next = await getPlanService().list();
      if (request === latestRequest) {
        plans.value = next;
        loaded.value = true;
      }
    } catch (err) {
      if (request === latestRequest) {
        loadError.value = errorMessage(err, 'Não foi possível carregar os Planos.');
      }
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
  });
  onUnmounted(() => {
    latestRequest++;
    document.removeEventListener('visibilitychange', reloadWhenVisible);
  });

  return { plans, activePlan, loaded, loadError, reload };
}
