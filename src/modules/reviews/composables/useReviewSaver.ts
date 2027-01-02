import { ref } from 'vue';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import { ReviewChangedError, ReviewValidationError } from '../services/review-service';

export function useReviewSaver<T>(
  reload: () => Promise<T | null>,
  onSettled: (fresh: T | null) => void,
) {
  const saving = ref(false);
  const failure = ref<SaveFailure | null>(null);
  const success = ref('');

  async function recover(message: string): Promise<void> {
    saving.value = true;
    const fresh = await reload();
    saving.value = false;
    if (fresh) {
      onSettled(fresh);
      failure.value = { message };
    } else {
      failure.value = {
        message: 'Os dados mudaram em outro dispositivo e não foi possível recarregá-los.',
        retry: () => recover(message),
      };
    }
  }

  async function save(action: () => Promise<void>, message: string): Promise<void> {
    if (saving.value) return;
    saving.value = true;
    failure.value = null;
    success.value = '';
    try {
      await action();
      onSettled(await reload());
      success.value = message;
    } catch (err) {
      const text = errorMessage(err, 'Não foi possível salvar.');
      if (err instanceof ReviewChangedError) await recover(text);
      else if (err instanceof ReviewValidationError) failure.value = { message: text };
      else failure.value = { message: text, retry: () => save(action, message) };
    } finally {
      saving.value = false;
    }
  }

  function clear() {
    // Uma gravação abandonada pode ter chegado ao banco.
    if (failure.value?.retry) void reload();
    failure.value = null;
    success.value = '';
  }

  return { saving, failure, success, save, clear };
}
