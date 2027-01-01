import { inject, provide, ref, type InjectionKey, type Ref } from 'vue';
import { getSubjectService } from '@/infrastructure/supabase';
import { errorMessage, type SaveFailure } from '@/shared/useReloadableList';
import {
  DuplicateSubjectError,
  SubjectConflictError,
  SubjectUnavailableError,
  type SubjectService,
} from '../services/subject-service';

export interface SaveRequest {
  run: (service: SubjectService) => Promise<void>;
  success: string;
  onDone?: () => void;
  onStale?: () => void;
}

export interface SubjectSaver {
  saving: Ref<boolean>;
  failure: Ref<SaveFailure | null>;
  success: Ref<string | null>;
  save: (request: SaveRequest) => Promise<void>;
  dismiss: () => void;
}

const KEY: InjectionKey<SubjectSaver> = Symbol('subject-saver');

export function provideSubjectSaver(reload: () => Promise<unknown>): SubjectSaver {
  const saving = ref(false);
  const failure = ref<SaveFailure | null>(null);
  const success = ref<string | null>(null);

  async function recover(request: SaveRequest, message: string): Promise<void> {
    saving.value = true;
    const reloaded = await reload();
    saving.value = false;
    if (reloaded) {
      request.onStale?.();
      failure.value = { message };
    } else {
      failure.value = {
        message: 'Os dados mudaram em outro dispositivo e não foi possível recarregá-los.',
        retry: () => recover(request, message),
      };
    }
  }

  async function save(request: SaveRequest): Promise<void> {
    if (saving.value) return;
    saving.value = true;
    failure.value = null;
    success.value = null;
    try {
      await request.run(getSubjectService());
      request.onDone?.();
      success.value = request.success;
      await reload();
    } catch (err) {
      const message = errorMessage(err, 'Não foi possível salvar.');
      if (err instanceof SubjectConflictError || err instanceof SubjectUnavailableError) {
        await recover(request, message);
      } else if (err instanceof DuplicateSubjectError) {
        failure.value = { message };
      } else {
        failure.value = { message, retry: () => save(request) };
      }
    } finally {
      saving.value = false;
    }
  }

  function dismiss() {
    failure.value = null;
    success.value = null;
  }

  const saver = { saving, failure, success, save, dismiss };
  provide(KEY, saver);
  return saver;
}

export function useSubjectSaver(): SubjectSaver {
  const saver = inject(KEY);
  if (!saver) throw new Error('useSubjectSaver exige provideSubjectSaver.');
  return saver;
}
