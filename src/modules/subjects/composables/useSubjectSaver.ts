import { inject, provide, ref, type InjectionKey, type Ref } from 'vue';
import { getSubjectService } from '@/infrastructure/supabase';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import {
  DuplicateSubjectError,
  StaleRecordError,
  RecordUnavailableError,
  type SubjectService,
} from '../services/subject-service';

export interface SaveRequest {
  run: (service: SubjectService) => Promise<void>;
  success: string;
  onDone?: () => void;
  /** Chamado também quando o item mudou em outro dispositivo. */
  onSettled?: () => void;
}

type Prepare = () => Promise<((request: SaveRequest) => void) | null>;

export interface SubjectSaver {
  saving: Ref<boolean>;
  failure: Ref<SaveFailure | null>;
  success: Ref<string | null>;
  save: (request: SaveRequest) => Promise<void>;
  /** Salva direto, a menos que `prepare` devolva quem deve pedir confirmação. */
  saveWithConfirmation: (request: SaveRequest, prepare: Prepare) => Promise<void>;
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
      request.onSettled?.();
      failure.value = { message };
    } else {
      failure.value = {
        message: 'Os dados mudaram em outro dispositivo e não foi possível recarregá-los.',
        retry: () => recover(request, message),
      };
    }
  }


  const save = (request: SaveRequest) => attempt(request);

  async function attempt(request: SaveRequest, prepare?: Prepare): Promise<void> {
    if (saving.value) return;
    saving.value = true;
    failure.value = null;
    success.value = null;
    try {
      const ask = await prepare?.();
      if (ask) {
        ask(request);
        return;
      }
      await request.run(getSubjectService());
      request.onDone?.();
      request.onSettled?.();
      success.value = request.success;
      await reload();
    } catch (err) {
      const message = errorMessage(err, 'Não foi possível salvar.');
      if (err instanceof StaleRecordError || err instanceof RecordUnavailableError) {
        await recover(request, message);
      } else if (err instanceof DuplicateSubjectError) {
        failure.value = { message };
      } else {
        failure.value = { message, retry: () => attempt(request, prepare) };
      }
    } finally {
      saving.value = false;
    }
  }

  function dismiss() {
    // Uma gravação abandonada pode ter chegado ao banco.
    if (failure.value?.retry) void reload();
    failure.value = null;
    success.value = null;
  }

  const saver = { saving, failure, success, save, saveWithConfirmation: attempt, dismiss };
  provide(KEY, saver);
  return saver;
}

export function useSubjectSaver(): SubjectSaver {
  const saver = inject(KEY);
  if (!saver) throw new Error('useSubjectSaver exige provideSubjectSaver.');
  return saver;
}
