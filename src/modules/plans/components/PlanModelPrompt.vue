<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { buildPlanModelPrompt } from '../services/plan-model-prompt';

const fields = reactive({ exam: '', role: '', examDate: '', syllabus: '' });
const prompt = computed(() => buildPlanModelPrompt(fields));
const status = ref<'idle' | 'copied' | 'failed'>('idle');
const open = ref(false);

watch(prompt, () => (status.value = 'idle'));

// Alternativa para navegadores que bloqueiam a Clipboard API.
function copyWithSelection(text: string): boolean {
  const previous = document.activeElement as HTMLElement | null;
  const area = document.createElement('textarea');
  area.value = text;
  area.readOnly = true;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  previous?.focus();
  return copied;
}

async function copy() {
  let copied: boolean;
  try {
    await navigator.clipboard.writeText(prompt.value);
    copied = true;
  } catch {
    copied = copyWithSelection(prompt.value);
  }
  status.value = copied ? 'copied' : 'failed';
  if (!copied) open.value = true;
}
</script>

<template>
  <section class="model-section" aria-labelledby="titulo-prompt">
    <h2 id="titulo-prompt" class="model-section__title">1. Gere o JSON em uma IA</h2>
    <p class="muted-text">
      Preencha os campos, copie o prompt e cole na IA de sua preferência. Este aplicativo não envia
      esses dados a nenhum serviço.
    </p>
    <div class="form-stack">
      <div class="field">
        <label for="campo-prompt-concurso" class="field__label">Concurso</label>
        <input id="campo-prompt-concurso" v-model="fields.exam" type="text" class="input" />
      </div>
      <div class="field">
        <label for="campo-prompt-cargo" class="field__label">Cargo</label>
        <input id="campo-prompt-cargo" v-model="fields.role" type="text" class="input" />
      </div>
      <div class="field">
        <label for="campo-prompt-data" class="field__label">Data da prova (opcional)</label>
        <input
          id="campo-prompt-data"
          v-model="fields.examDate"
          type="date"
          max="9999-12-31"
          class="input"
        />
      </div>
      <div class="field">
        <label for="campo-prompt-conteudo" class="field__label">Conteúdo programático</label>
        <textarea
          id="campo-prompt-conteudo"
          v-model="fields.syllabus"
          rows="6"
          class="input"
        ></textarea>
      </div>
      <details class="subject-card__topics" :open="open">
        <summary @click.prevent="open = !open">Ver prompt</summary>
        <pre class="model-prompt" tabindex="0">{{ prompt }}</pre>
      </details>
      <div class="actions-row">
        <button type="button" class="button button--secondary" @click="copy">Copiar prompt</button>
        <span role="status" class="muted-text">
          <template v-if="status === 'copied'">Prompt copiado.</template>
          <template v-else-if="status === 'failed'">
            Não foi possível copiar. Selecione o texto do prompt e copie manualmente.
          </template>
        </span>
      </div>
    </div>
  </section>
</template>
