<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import { getSessionService } from '@/infrastructure/supabase';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import { SessionChangedError, SessionPlanUnavailableError } from '../services/session-service';
import type { StudySession } from '../types';

const props = defineProps<{ session: StudySession }>();
const emit = defineEmits<{
  attempted: [];
  deleted: [];
  cancel: [];
  refused: [message: string];
}>();

const saving = ref(false);
const failure = ref<SaveFailure | null>(null);
const root = ref<HTMLElement | null>(null);
const cancelButton = ref<HTMLButtonElement | null>(null);
onMounted(() => cancelButton.value?.focus());

async function confirm(): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  failure.value = null;
  emit('attempted');
  try {
    await getSessionService().remove(props.session);
    emit('deleted');
  } catch (err) {
    const message = errorMessage(err, 'Não foi possível apagar a Sessão.');
    if (err instanceof SessionChangedError || err instanceof SessionPlanUnavailableError) {
      emit('refused', message);
    } else {
      failure.value = { message, retry: confirm };
      await nextTick();
      root.value?.querySelector('button')?.focus();
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div
    ref="root"
    class="session-item__full"
    role="group"
    :aria-labelledby="`confirmar-${session.id}`"
  >
    <p :id="`confirmar-${session.id}`" class="session-confirm">
      Apagar esta Sessão definitivamente?
      <template v-if="session.blockId">O Bloco vinculado não será alterado.</template>
    </p>
    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <div v-if="saving" class="alert plans-feedback subject-feedback__saving" role="status">
      Apagando...
    </div>
    <div v-else class="actions-row">
      <button v-if="!failure" type="button" class="button button--danger" @click="confirm">
        Sim, apagar
      </button>
      <button
        ref="cancelButton"
        type="button"
        class="button button--secondary"
        @click="emit('cancel')"
      >
        {{ failure ? 'Fechar' : 'Cancelar' }}
      </button>
    </div>
  </div>
</template>
