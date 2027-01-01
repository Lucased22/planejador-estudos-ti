import { computed } from 'vue';
import { getPlanService } from '@/infrastructure/supabase';
import { useRemoteData } from '@/shared/useRemoteData';
import type { Plan } from '../types';


export function usePlans() {
  const { data: plans, ...rest } = useRemoteData<Plan[]>(
    () => getPlanService().list(),
    [],
    'Não foi possível carregar os Planos.',
  );
  const activePlan = computed(() => plans.value.find((plan) => plan.isActive) ?? null);
  return { plans, activePlan, ...rest };
}
