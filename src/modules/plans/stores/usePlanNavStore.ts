import { computed, ref, shallowRef } from 'vue';
import { defineStore, getActivePinia } from 'pinia';
import { getPlanService } from '@/infrastructure/supabase';
import type { Plan } from '../types';

export const usePlanNavStore = defineStore('plan-nav', () => {
  const plans = shallowRef<Plan[]>([]);
  const failed = ref(false);
  const activePlan = computed(() => plans.value.find((plan) => plan.isActive) ?? null);
  let request = 0;

  function sync(list: Plan[]) {
    request += 1;
    plans.value = list;
    failed.value = false;
  }

  async function refresh() {
    const current = ++request;
    try {
      const list = await getPlanService().list();
      if (current === request) sync(list);
    } catch {
      if (current === request) failed.value = true;
    }
  }

  function reset() {
    sync([]);
  }

  return { plans, activePlan, failed, sync, refresh, reset };
});

// Telas montadas isoladamente não têm a navegação para atualizar.
export function syncPlanNav(list?: Plan[]) {
  if (!getActivePinia()) return;
  const store = usePlanNavStore();
  if (list) store.sync(list);
  else void store.refresh();
}
