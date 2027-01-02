<script setup lang="ts">
import { onMounted, reactive, ref, useId } from 'vue';
import {
  DEFAULT_DIFFICULTY,
  DEFAULT_WEIGHT,
  DIFFICULTY_OPTIONS,
  WEIGHT_OPTIONS,
  validateSubjectInput,
  type SubjectErrors,
} from '../services/subject-rules';
import type { SubjectInput } from '../types';

const props = defineProps<{ initial?: SubjectInput; submitLabel: string; saving: boolean }>();
const emit = defineEmits<{ submit: [input: SubjectInput]; cancel: [] }>();

const uid = useId();
const nameInput = ref<HTMLInputElement | null>(null);
const form = reactive<SubjectInput>({
  name: props.initial?.name ?? '',
  weight: props.initial?.weight ?? DEFAULT_WEIGHT,
  difficulty: props.initial?.difficulty ?? DEFAULT_DIFFICULTY,
});
const errors = ref<SubjectErrors>({});

const scales = [
  { key: 'weight', legend: 'Peso', hint: 'Quanto a Disciplina é cobrada na prova.', options: WEIGHT_OPTIONS },
  { key: 'difficulty', legend: 'Dificuldade', hint: 'Quanto você já domina a Disciplina.', options: DIFFICULTY_OPTIONS },
] as const;

onMounted(() => nameInput.value?.focus());

function submit() {
  const result = validateSubjectInput(form);
  errors.value = result.valid ? {} : result.errors;
  if (result.valid) emit('submit', result.value);
}
</script>

<template>
  <form class="form-stack" novalidate @submit.prevent="submit">
    <div class="field">
      <label :for="`${uid}-name`" class="field__label">Nome da Disciplina</label>
      <input
        :id="`${uid}-name`"
        ref="nameInput"
        v-model="form.name"
        type="text"
        class="input"
        required
        autocomplete="off"
        :disabled="saving"
        :aria-invalid="Boolean(errors.name)"
        :aria-describedby="errors.name ? `${uid}-name-error` : undefined"
      />
      <p v-if="errors.name" :id="`${uid}-name-error`" class="field__error" role="alert">
        {{ errors.name }}
      </p>
    </div>

    <div class="form-grid">
      <fieldset v-for="scale in scales" :key="scale.key" class="fieldset" :disabled="saving">
        <legend class="field__label">{{ scale.legend }}</legend>
        <p class="field__hint">{{ scale.hint }}</p>
        <div class="choice-group">
          <label v-for="option in scale.options" :key="option.value" class="choice">
            <input
              v-model="form[scale.key]"
              type="radio"
              :name="`${uid}-${scale.key}`"
              :value="option.value"
            />
            {{ option.label }}
          </label>
        </div>
        <p v-if="errors[scale.key]" class="field__error" role="alert">{{ errors[scale.key] }}</p>
      </fieldset>
    </div>

    <div class="actions-row">
      <button type="submit" class="button button--primary" :disabled="saving">
        {{ saving ? 'Salvando...' : submitLabel }}
      </button>
      <button type="button" class="button button--secondary" :disabled="saving" @click="emit('cancel')">
        Cancelar
      </button>
    </div>
  </form>
</template>
