<script setup lang="ts">
import { nextTick, onMounted, ref, useId, watch } from 'vue';
import { validateTopicName } from '../services/subject-rules';

const props = defineProps<{
  initial?: string;
  label: string;
  submitLabel: string;
  saving: boolean;
  editing?: boolean;
}>();
const emit = defineEmits<{ submit: [name: string, reset: () => void]; cancel: [] }>();

const uid = useId();
const input = ref<HTMLInputElement | null>(null);
const name = ref(props.initial ?? '');
const error = ref<string | null>(null);
let refocus = false;

onMounted(() => {
  if (props.editing) input.value?.focus();
});

watch(
  () => props.saving,
  async (saving) => {
    if (!saving && refocus) {
      refocus = false;
      await nextTick();
      input.value?.focus();
    }
  },
);

function reset() {
  name.value = '';
  refocus = true;
}

function submit() {
  const result = validateTopicName(name.value);
  error.value = result.valid ? null : result.error;
  if (result.valid) emit('submit', result.value, reset);
}
</script>

<template>
  <form class="field topic-form" novalidate @submit.prevent="submit">
    <label :for="uid" class="field__label">{{ label }}</label>
    <div class="topic-form__row">
      <input
        :id="uid"
        ref="input"
        v-model="name"
        type="text"
        class="input"
        autocomplete="off"
        :disabled="saving"
        :aria-invalid="Boolean(error)"
        :aria-describedby="error ? `${uid}-error` : undefined"
      />
      <button type="submit" class="button button--secondary" :disabled="saving">
        {{ submitLabel }}
      </button>
      <button
        v-if="editing"
        type="button"
        class="button button--secondary"
        :disabled="saving"
        @click="emit('cancel')"
      >
        Cancelar
      </button>
    </div>
    <p v-if="error" :id="`${uid}-error`" class="field__error" role="alert">{{ error }}</p>
  </form>
</template>

<style scoped>
.topic-form {
  margin-top: var(--space-2);
}

.topic-form__row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.topic-form__row .input {
  flex: 1 1 14rem;
}
</style>
