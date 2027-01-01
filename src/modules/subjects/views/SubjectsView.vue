<script setup lang="ts">
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { getPlanService, getSubjectService } from '@/infrastructure/supabase';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import { useReloadableList } from '@/shared/useReloadableList';
import SubjectCard from '../components/SubjectCard.vue';
import SubjectForm from '../components/SubjectForm.vue';
import { provideSubjectSaver } from '../composables/useSubjectSaver';
import type { Subject, SubjectInput } from '../types';

const planId = String(useRoute().params.id);

interface PageData {
  planName: string | null;
  subjects: Subject[];
}

const { data, loaded, loadError, reload } = useReloadableList<PageData>(
  async () => {
    const plan = (await getPlanService().list()).find((item) => item.id === planId);
    if (!plan) return { planName: null, subjects: [] };
    return { planName: plan.name, subjects: await getSubjectService().listByPlan(planId) };
  },
  { planName: null, subjects: [] },
  'Não foi possível carregar as Disciplinas.',
);
const { saving, failure, success, save, dismiss } = provideSubjectSaver(reload);

const newSubjectId = ref<string | null>(null);

function openForm() {
  dismiss();
  newSubjectId.value = crypto.randomUUID();
}

function closeForm() {
  newSubjectId.value = null;
}

function create(input: SubjectInput) {
  const id = newSubjectId.value!;
  void save({
    run: (service) => service.createSubject(id, planId, input),
    success: 'Disciplina criada.',
    onDone: closeForm,
    onStale: closeForm,
  });
}
</script>

<template>
  <section class="card" aria-labelledby="titulo-disciplinas">
    <div class="plans-header">
      <div class="subject-card__info">
        <h1 id="titulo-disciplinas" class="card__title">Disciplinas</h1>
        <p v-if="data.planName" class="muted-text subject-page__plan">{{ data.planName }}</p>
      </div>
      <button
        v-if="data.planName && !newSubjectId"
        type="button"
        class="button button--primary"
        @click="openForm"
      >
        Nova Disciplina
      </button>
    </div>

    <div class="subject-feedback">
      <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
      <LoadState
        v-else
        :loaded="loaded"
        :error="loadError"
        loading-text="Carregando Disciplinas..."
        @retry="reload"
      />
      <div v-if="saving" class="alert plans-feedback subject-feedback__saving" role="status">
        Salvando...
      </div>
      <div v-else-if="success" class="alert alert--success plans-feedback" role="status">
        {{ success }}
      </div>
    </div>

    <template v-if="loaded">
      <template v-if="!data.planName">
        <p role="alert">Este Plano não está mais disponível.</p>
        <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
      </template>
      <template v-else>
        <SubjectForm
          v-if="newSubjectId"
          submit-label="Criar Disciplina"
          :saving="saving"
          @submit="create"
          @cancel="closeForm(); dismiss()"
        />
        <p v-else-if="data.subjects.length === 0">Este Plano ainda não tem Disciplinas.</p>
        <ul class="subject-list">
          <SubjectCard v-for="subject in data.subjects" :key="subject.id" :subject="subject" />
        </ul>
      </template>
    </template>
  </section>
</template>
