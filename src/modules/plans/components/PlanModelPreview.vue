<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { getPlanService } from '@/infrastructure/supabase';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import { pastExamDateWarning } from '../services/plan-model-rules';
import { validatePlanInput } from '../services/plan-rules';
import type { CalendarDate, PlanModel } from '../types';

const props = defineProps<{
  planId: string;
  model: PlanModel;
  today: CalendarDate;
  activePlanName?: string;
  isPreNotice?: boolean;
  sourceUrl?: string;
}>();
const emit = defineEmits<{ back: [] }>();

const router = useRouter();
const heading = ref<HTMLElement | null>(null);
const dateInput = ref<HTMLInputElement | null>(null);
const examDate = ref(props.model.exam_date ?? '');
const dateError = ref<string | null>(null);
const saving = ref(false);
const failure = ref<SaveFailure | null>(null);
// Depois de uma falha o Plano pode ter sido gravado; só a mesma gravação pode ser repetida.
const attempted = ref(false);


const count = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;
const topicCount = (total: number) => count(total, 'Tópico', 'Tópicos');
const summary = computed(() => {
  const topics = props.model.subjects.reduce((sum, subject) => sum + subject.topics.length, 0);
  return `${count(props.model.subjects.length, 'Disciplina', 'Disciplinas')} e ${topicCount(topics)}`;
});
const warning = computed(() => pastExamDateWarning(examDate.value || null, props.today));

watch(examDate, () => (dateError.value = null));
onMounted(() => heading.value?.focus());

async function create(): Promise<void> {
  if (saving.value) return;
  const check = validatePlanInput({ name: props.model.name, examDate: examDate.value });
  if (dateInput.value?.validity.badInput || !check.valid) {
    dateError.value = 'Informe uma data da prova válida.';
    dateInput.value?.focus();
    return;
  }
  failure.value = null;
  attempted.value = true;
  saving.value = true;
  try {
    const created = await getPlanService().createFromModel(props.planId, {
      ...props.model,
      exam_date: check.value.examDate,
    });
    await router.push(`/planos/${created.id}/disciplinas`);
  } catch (err) {
    failure.value = {
      message: `${errorMessage(err, 'Não foi possível criar o Plano.')} Tente novamente para confirmar a criação sem duplicar o Plano.`,
      retry: create,
    };
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="grid grid--main" aria-labelledby="titulo-previa">
    <div class="card preview-summary">
      <h2 id="titulo-previa" ref="heading" class="eyebrow" tabindex="-1">Prévia do Plano</h2>
      <p class="headline">{{ model.name }}</p>
      <p class="muted-text">{{ summary }}</p>

      <p v-if="isPreNotice" class="alert alert--warning">
        Pré-edital: este modelo é uma hipótese baseada em editais anteriores e pode ser diferente
        do edital oficial.
      </p>
      <p v-if="activePlanName" class="alert alert--info">
        "{{ activePlanName }}" continuará sendo o Plano ativo. Você pode trocar depois.
      </p>
      <p v-if="sourceUrl" class="small-text">
        <a :href="sourceUrl" target="_blank" rel="noopener noreferrer">
          Consultar a fonte do modelo (abre em nova aba)
        </a>
      </p>

      <div class="field">
        <label for="campo-previa-data" class="field__label">Data da prova (opcional)</label>
        <input
          id="campo-previa-data"
          ref="dateInput"
          v-model="examDate"
          type="date"
          max="9999-12-31"
          class="input"
          :disabled="attempted"
          :aria-invalid="Boolean(dateError)"
          aria-describedby="ajuda-previa-data"
        />
        <p id="ajuda-previa-data" class="field__hint" aria-live="polite">
          <span v-if="dateError" class="field__error">{{ dateError }}</span>
          <span v-else-if="warning" class="field__warning">{{ warning }}</span>
        </p>
        <button
          v-if="examDate"
          type="button"
          class="button button--ghost button--sm align-start"
          :disabled="attempted"
          @click="examDate = ''"
        >
          Remover data
        </button>
      </div>

      <div class="preview-actions">
        <p v-if="!attempted" class="field__hint">
          Nada foi gravado ainda. Depois de criar o Plano, você pode editar Disciplinas e Tópicos.
        </p>
        <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
        <div class="actions-row">
          <RouterLink v-if="failure" to="/planos" class="button button--secondary">
            Ver Planos
          </RouterLink>
          <span v-if="saving" role="status">Criando Plano...</span>
          <button v-if="!attempted" type="button" class="button button--primary" @click="create">
            Criar Plano
          </button>
          <button
            v-if="!attempted"
            type="button"
            class="button button--secondary"
            @click="emit('back')"
          >
            Voltar
          </button>
        </div>
      </div>
    </div>

    <div class="card preview-subjects">
      <h3 class="card__title">Disciplinas</h3>
      <ul class="list">
        <li v-for="subject in model.subjects" :key="subject.name" class="list-item">
          <div class="list-item__info">
            <h4 class="item-title">{{ subject.name }}</h4>
            <p class="muted-text small-text">
              Peso {{ subject.weight }} · Dificuldade {{ subject.difficulty }} ·
              {{ topicCount(subject.topics.length) }}
            </p>
            <details class="disclosure">
              <summary :aria-label="`Ver Tópicos de ${subject.name}`">Ver Tópicos</summary>
              <ol class="numbered-list small-text">
                <li v-for="(topic, index) in subject.topics" :key="index">{{ topic }}</li>
              </ol>
            </details>
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.preview-summary,
.preview-actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.preview-summary p {
  margin: 0;
}

.preview-actions {
  padding-top: var(--space-4);
  border-top: 1px solid var(--color-border);
}

@media (min-width: 1200px) {
  .preview-subjects {
    order: -1;
  }

  .preview-summary {
    position: sticky;
    top: var(--space-4);
  }
}
</style>
