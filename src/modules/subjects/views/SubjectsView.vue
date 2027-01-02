<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import EmptyState from '@/shared/EmptyState.vue';
import PageHeader from '@/shared/PageHeader.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { getPlanService, getSubjectService } from '@/infrastructure/supabase';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import SubjectCard from '../components/SubjectCard.vue';
import SubjectForm from '../components/SubjectForm.vue';
import { provideSubjectSaver } from '../composables/useSubjectSaver';
import type { Subject, SubjectInput } from '../types';

const planId = String(useRoute().params.id);

interface PageData {
  planName: string | null;
  subjects: Subject[];
}

const { data, loaded, loadError, reload } = useRemoteData<PageData>(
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
    onSettled: closeForm,
  });
}
</script>

<template>
  <section aria-labelledby="titulo-disciplinas">
    <PageHeader title-id="titulo-disciplinas" title="Disciplinas" :subtitle="data.planName">
      <button
        v-if="data.planName && !newSubjectId"
        type="button"
        class="button button--primary"
        @click="openForm"
      >
        <AppIcon name="plus" :size="16" />Nova Disciplina
      </button>
    </PageHeader>

    <div class="feedback--sticky">
      <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
      <LoadState
        v-else
        :loaded="loaded"
        :error="loadError"
        loading-text="Carregando Disciplinas..."
        @retry="reload"
      />
      <SaveFeedback :saving="saving" :success="success" />
    </div>

    <template v-if="loaded">
      <EmptyState v-if="!data.planName" alert message="Este Plano não está mais disponível.">
        <RouterLink to="/planos" class="button button--secondary">Voltar para Planos</RouterLink>
      </EmptyState>
      <template v-else>
        <div v-if="newSubjectId" class="card new-subject">
          <h2 class="card__title">Nova Disciplina</h2>
          <SubjectForm
            submit-label="Criar Disciplina"
            :saving="saving"
            @submit="create"
            @cancel="closeForm(); dismiss()"
          />
        </div>
        <EmptyState
          v-else-if="data.subjects.length === 0"
          icon="book"
          message="Este Plano ainda não tem Disciplinas."
        />
        <ul class="list stack">
          <SubjectCard v-for="subject in data.subjects" :key="subject.id" :subject="subject" :subjects="data.subjects" :plan-id="planId" />
        </ul>
      </template>
    </template>
  </section>
</template>

<style scoped>
.new-subject {
  margin-bottom: var(--space-4);
}
</style>
