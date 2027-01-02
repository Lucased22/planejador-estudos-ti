<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { getPlanService } from '@/infrastructure/supabase';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import { confirmsDeletion } from '../services/plan-rules';
import {
  PlanConflictError,
  PlanHasTimerError,
  PlanUnavailableError,
  PlanValidationError,
} from '../services/plan-service';
import type { Plan } from '../types';

const props = defineProps<{ plan: Plan; action: 'archive' | 'delete' }>();
const emit = defineEmits<{
  done: [];
  cancel: [attempted: boolean];
  refused: [message: string];
}>();

const typed = ref('');
const saving = ref(false);
const failure = ref<SaveFailure | null>(null);
const root = ref<HTMLElement | null>(null);
let attempted = false;

const deleting = computed(() => props.action === 'delete');
const allowed = computed(() => !deleting.value || confirmsDeletion(props.plan.name, typed.value));
const fieldId = `confirmar-nome-${props.plan.id}`;

onMounted(() => root.value?.querySelector<HTMLElement>('.input, [data-cancel]')?.focus());

async function confirm(): Promise<void> {
  if (saving.value || !allowed.value) return;
  saving.value = true;
  attempted = true;
  failure.value = null;
  try {
    if (deleting.value) await getPlanService().remove(props.plan, typed.value);
    else await getPlanService().archive(props.plan);
    emit('done');
  } catch (err) {
    const message = errorMessage(err, 'Não foi possível concluir a ação.');
    if (err instanceof PlanConflictError || err instanceof PlanUnavailableError) {
      emit('refused', message);
    } else if (err instanceof PlanHasTimerError || err instanceof PlanValidationError) {
      failure.value = { message };
    } else {
      failure.value = { message, retry: confirm };
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <form
    ref="root"
    class="confirm form-stack"
    :class="{ 'confirm--neutral': !deleting }"
    :aria-labelledby="`acao-${plan.id}`"
    @submit.prevent="confirm"
  >
    <template v-if="deleting">
      <p :id="`acao-${plan.id}`" class="plan-confirm__text">
        Excluir <strong class="plan-confirm__name">{{ plan.name }}</strong> definitivamente? Todas
        as Disciplinas, Tópicos, Blocos, Sessões e Revisões deste Plano serão apagados. Não é
        possível desfazer.
      </p>
      <div class="field">
        <label :for="fieldId" class="field__label">Digite o nome do Plano para confirmar</label>
        <component
          :is="/[\r\n]/.test(plan.name) ? 'textarea' : 'input'"
          :id="fieldId"
          :value="typed"
          type="text"
          class="input"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :disabled="saving"
          @input="typed = ($event.target as HTMLInputElement).value"
        />
      </div>
    </template>
    <p v-else :id="`acao-${plan.id}`" class="plan-confirm__text">
      Arquivar <strong>{{ plan.name }}</strong>? O histórico continua disponível para consulta, mas
      o Plano não poderá mais ser alterado nem reativado.
      <template v-if="plan.isActive">Você ficará sem Plano ativo até escolher outro.</template>
    </p>
    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <div class="actions-row">
      <button
        type="submit"
        class="button"
        :class="deleting ? 'button--danger' : 'button--primary'"
        :disabled="saving || !allowed"
      >
        {{ saving ? 'Salvando...' : deleting ? 'Excluir definitivamente' : 'Sim, arquivar' }}
      </button>
      <button
        type="button"
        class="button button--secondary"
        data-cancel
        :disabled="saving"
        @click="emit('cancel', attempted)"
      >
        Cancelar
      </button>
    </div>
  </form>
</template>

<style scoped>
.confirm .plan-confirm__text {
  margin: 0;
  font-weight: 400;
}

.plan-confirm__name {
  white-space: pre-wrap;
}
</style>
