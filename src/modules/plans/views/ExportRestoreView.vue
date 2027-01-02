<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import PageHeader from '@/shared/PageHeader.vue';
import { syncPlanNav } from '../stores/usePlanNavStore';
import { computed, nextTick, ref, shallowRef } from 'vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { getExportService } from '@/infrastructure/supabase';
import { useCurrentDay } from '@/modules/auth/composables/useCurrentDay';
import { detectBrowserTimezone } from '@/modules/auth/services/timezone';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { errorMessage, type SaveFailure } from '@/shared/useRemoteData';
import { MAX_EXPORT_BYTES, summarizeExport } from '../services/export-rules';
import { InvalidExportError } from '../services/export-service';
import { formatExamDate, todayInTimezone } from '../services/plan-rules';
import type { DataExport } from '../types';

const authStore = useAuthStore();
const currentDay = useCurrentDay();

const exporting = ref(false);
const exportFailure = ref<SaveFailure | null>(null);
const exported = ref(false);

async function download(): Promise<void> {
  if (exporting.value) return;
  exporting.value = true;
  exported.value = false;
  exportFailure.value = null;
  try {
    const text = await getExportService().exportData();
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `planejador-estudos-${currentDay()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    exported.value = true;
  } catch (err) {
    exportFailure.value = {
      message: errorMessage(err, 'Não foi possível exportar os dados.'),
      retry: download,
    };
  } finally {
    exporting.value = false;
  }
}

const fileInput = ref<HTMLInputElement | null>(null);
const chooseButton = ref<HTMLButtonElement | null>(null);
const previewHeading = ref<HTMLElement | null>(null);
const result = ref<HTMLElement | null>(null);
const preview = shallowRef<{ restoreId: string; fileName: string; data: DataExport } | null>(null);
const errors = ref<string[]>([]);
const restoring = ref(false);
const restoreFailure = ref<SaveFailure | null>(null);
const restored = ref<number | null>(null);
const summary = computed(() => preview.value && summarizeExport(preview.value.data));
const exportedOn = computed(() => {
  if (!preview.value) return '';
  const timezone = authStore.profile?.timezone ?? detectBrowserTimezone();
  return formatExamDate(todayInTimezone(timezone, new Date(preview.value.data.exported_at)));
});
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

async function focusLater(target: { value: HTMLElement | null }) {
  await nextTick();
  target.value?.focus();
}

async function loadFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  input.value = '';
  errors.value = [];
  restored.value = null;
  restoreFailure.value = null;
  if (!file.name.toLowerCase().endsWith('.json')) {
    errors.value = ['Escolha um arquivo com extensão .json.'];
    return;
  }
  if (file.size > MAX_EXPORT_BYTES) {
    errors.value = ['O arquivo passa do limite de 20 MB.'];
    return;
  }
  try {
    const data = getExportService().parse(await file.text());
    preview.value = { restoreId: crypto.randomUUID(), fileName: file.name, data };
    await focusLater(previewHeading);
  } catch (err) {
    errors.value =
      err instanceof InvalidExportError
        ? err.errors
        : ['Não foi possível ler o arquivo. Tente novamente.'];
  }
}

async function restore(): Promise<void> {
  if (restoring.value || !preview.value) return;
  const { restoreId, data } = preview.value;
  restoring.value = true;
  restoreFailure.value = null;
  try {
    await getExportService().restore(restoreId, data);
    restored.value = data.plans.length;
    syncPlanNav();
    preview.value = null;
    await focusLater(result);
  } catch (err) {
    if (err instanceof InvalidExportError) {
      errors.value = err.errors;
      preview.value = null;
      await focusLater(chooseButton);
    } else {
      restoreFailure.value = {
        message: errorMessage(err, 'Não foi possível restaurar a Exportação.'),
        retry: restore,
      };
    }
  } finally {
    restoring.value = false;
  }
}

function cancel() {
  preview.value = null;
  restoreFailure.value = null;
  void focusLater(chooseButton);
}
</script>

<template>
  <section class="page--medium" aria-labelledby="titulo-exportacao">
    <PageHeader title-id="titulo-exportacao" title="Exportação e restauração">
      <RouterLink to="/perfil" class="button button--secondary">
        <AppIcon name="back" :size="16" />Voltar ao Perfil
      </RouterLink>
    </PageHeader>

    <section class="card" aria-labelledby="titulo-exportar">
      <h2 id="titulo-exportar" class="card__title">Exportar dados</h2>
      <p class="card__subtitle">
        Baixa um arquivo JSON com todos os seus Planos, inclusive os arquivados, com Disciplinas,
        Ciclo, Sessões e Revisões. Um Cronômetro em andamento não entra no arquivo.
      </p>
      <ErrorAlert v-if="exportFailure" :message="exportFailure.message" :retry="exportFailure.retry" />
      <div v-if="exported" class="alert alert--success feedback" role="status">
        Exportação gerada. Confira o arquivo nos seus downloads.
      </div>
      <button type="button" class="button button--primary" :disabled="exporting" @click="download">
        <AppIcon name="download" :size="16" />{{ exporting ? 'Exportando...' : 'Exportar dados (JSON)' }}
      </button>
    </section>

    <section class="card card--stacked" aria-labelledby="titulo-restaurar">
      <h2 id="titulo-restaurar" class="card__title">Restaurar Exportação</h2>
      <p class="card__subtitle">
        Recupera os Planos de uma Exportação como Planos novos nesta conta
        (<strong>{{ authStore.user?.email }}</strong>). Nada do que já existe é alterado. Para criar
        um Plano a partir de um Modelo de plano, use
        <RouterLink to="/planos/novo/importar">Importar modelo</RouterLink>.
      </p>

      <div v-if="restored !== null" ref="result" class="alert alert--success feedback" role="status" tabindex="-1">
        <span>
          {{ plural(restored, 'Plano restaurado', 'Planos restaurados') }}.
          <RouterLink to="/planos">Ver Planos</RouterLink>
        </span>
      </div>
      <div v-if="errors.length > 0" class="alert alert--error feedback" role="alert">
        <div>
          <strong>Não é possível restaurar este arquivo.</strong>
          <ul class="alert-list">
            <li v-for="(error, i) in errors" :key="i">{{ error }}</li>
          </ul>
        </div>
      </div>

      <input
        ref="fileInput"
        type="file"
        accept=".json,application/json"
        aria-label="Arquivo de Exportação"
        hidden
        @change="loadFile"
      />

      <div v-if="preview && summary" class="form-stack panel">
        <h3 ref="previewHeading" class="restore-title" tabindex="-1">Confira antes de restaurar</h3>
        <p class="muted-text restore-text">
          {{ preview.fileName }}, exportado em {{ exportedOn }}:
          {{ plural(summary.plans, 'Plano', 'Planos') }} ({{
            plural(summary.archived, 'arquivado', 'arquivados')
          }}), {{ plural(summary.subjects, 'Disciplina', 'Disciplinas') }},
          {{ plural(summary.sessions, 'Sessão', 'Sessões') }} e
          {{ plural(summary.reviews, 'Revisão', 'Revisões') }}.
        </p>
        <ul class="list">
          <li v-for="plan in preview.data.plans" :key="plan.id" class="list-item">
            <p class="item-title list-item__info">
              {{ plan.name }}
              <span v-if="plan.archived_at" class="badge">Arquivado</span>
            </p>
            <span class="muted-text">{{ plural(plan.study_sessions.length, 'Sessão', 'Sessões') }}</span>
          </li>
        </ul>
        <p class="field__hint">
          Restaurar o mesmo arquivo outra vez cria outra cópia dos Planos.
          <template v-if="preview.data.profile">
            O fuso da Exportação ({{ preview.data.profile.timezone }}) não altera o do seu Perfil.
          </template>
        </p>
        <ErrorAlert v-if="restoreFailure" :message="restoreFailure.message" :retry="restoreFailure.retry" />
        <p v-if="restoreFailure" class="field__hint">
          Se a restauração tiver chegado ao servidor, tentar novamente não duplica os Planos.
          Confira a lista de Planos antes de cancelar.
        </p>
        <div class="actions-row">
          <button type="button" class="button button--primary" :disabled="restoring" @click="restore">
            {{ restoring ? 'Restaurando...' : 'Restaurar como Planos novos' }}
          </button>
          <button type="button" class="button button--secondary" :disabled="restoring" @click="cancel">
            Cancelar
          </button>
        </div>
      </div>
      <button
        v-else
        ref="chooseButton"
        type="button"
        class="button button--secondary"
        @click="fileInput?.click()"
      >
        <AppIcon name="upload" :size="16" />Escolher arquivo de Exportação
      </button>
      <p class="field__hint restore-hint">
        Para testar uma Exportação sem misturar com seus dados, entre com outra conta em uma janela
        anônima, use o mesmo fuso e restaure o arquivo nela.
      </p>
    </section>
  </section>
</template>

<style scoped>
.restore-title,
.restore-text {
  margin: 0;
}

.restore-title {
  font-size: 1rem;
}

.restore-hint {
  margin-top: 0.75rem;
}

.restore-text {
  overflow-wrap: anywhere;
}
</style>
