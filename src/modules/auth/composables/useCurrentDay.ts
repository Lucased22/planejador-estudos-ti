import { computed, onMounted, onUnmounted, ref, type ComputedRef } from 'vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { todayInTimezone } from '@/modules/plans/services/plan-rules';
import type { CalendarDate } from '@/modules/plans/types';
import { detectBrowserTimezone } from '../services/timezone';

export function useCurrentDay(): () => CalendarDate {
  const authStore = useAuthStore();
  return () => todayInTimezone(authStore.profile?.timezone ?? detectBrowserTimezone(), new Date());
}

/** Acompanha a virada do dia enquanto a tela está aberta. */
export function useToday(): ComputedRef<CalendarDate> {
  const currentDay = useCurrentDay();
  const tick = ref(0);
  let interval: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    interval = setInterval(() => tick.value++, 30_000);
  });
  onUnmounted(() => clearInterval(interval));
  return computed(() => {
    void tick.value;
    return currentDay();
  });
}
