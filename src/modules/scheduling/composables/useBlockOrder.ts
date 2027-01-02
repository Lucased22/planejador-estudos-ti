import { ref } from 'vue';
import { getSchedulingService } from '@/infrastructure/supabase';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import { ScheduleConflictError, ScheduleUnavailableError } from '../services/scheduling-service';
import type { BlockRef } from '../types';

export function useBlockOrder(planId: () => string, reload: () => Promise<unknown>) {
  const saving = ref(false);
  const failure = ref<SaveFailure | null>(null);
  const success = ref<string | null>(null);

  async function recover(message: string): Promise<void> {
    saving.value = true;
    const reloaded = await reload();
    saving.value = false;
    failure.value = reloaded
      ? { message }
      : {
          message: 'Os dados mudaram em outro dispositivo e não foi possível recarregá-los.',
          retry: () => recover(message),
        };
  }

  async function reorder(roundNumber: number, order: BlockRef[], message: string): Promise<void> {
    if (saving.value) return;
    saving.value = true;
    failure.value = null;
    success.value = null;
    try {
      await getSchedulingService().reorderBlocks(planId(), roundNumber, order);
      success.value = message;
      await reload();
    } catch (err) {
      const text = errorMessage(err, 'Não foi possível mudar a ordem dos Blocos.');
      if (err instanceof ScheduleConflictError || err instanceof ScheduleUnavailableError) {
        await recover(text);
      } else {
        failure.value = { message: text, retry: () => reorder(roundNumber, order, message) };
      }
    } finally {
      saving.value = false;
    }
  }

  return { saving, failure, success, reorder };
}

export type BlockOrder = ReturnType<typeof useBlockOrder>;
