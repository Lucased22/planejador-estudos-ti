import { computed } from 'vue';
import { getPlanService } from '@/infrastructure/supabase';
import { useReloadableList } from '@/shared/useReloadableList';
import type { Plan } from '../types';

export { errorMessage, type SaveFailure } from '@/shared/useReloadableList';

export function usePlans() {
  const { data: plans, ...rest } = useReloadableList<Plan[]>(
    () => getPlanService().list(),
    [],
    'Não foi possível carregar os Planos.',
  );
  const activePlan = computed(() => plans.value.find((plan) => plan.isActive) ?? null);
  return { plans, activePlan, ...rest };
}
