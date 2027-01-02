<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import PageHeader from '@/shared/PageHeader.vue';
import ExamDate from '../components/ExamDate.vue';
import { builtInPlanModels } from '../models/built-in-plan-models';
</script>

<template>
  <section aria-labelledby="titulo-novo-plano">
    <PageHeader title-id="titulo-novo-plano" title="Novo Plano" subtitle="Escolha como começar.">
      <RouterLink to="/planos" class="button button--secondary">Cancelar</RouterLink>
    </PageHeader>

    <ul class="list grid grid--options">
      <li class="card option">
        <span class="option__icon"><AppIcon name="plus" /></span>
        <h2 class="option__title">Plano em branco</h2>
        <p class="muted-text">Cadastre Disciplinas e Tópicos manualmente.</p>
        <RouterLink to="/planos/novo/em-branco" class="button button--primary">
          Plano em branco
        </RouterLink>
      </li>
      <li class="card option">
        <span class="option__icon"><AppIcon name="upload" /></span>
        <h2 class="option__title">Importar modelo</h2>
        <p class="muted-text">Use um JSON gerado por uma IA ou salvo em arquivo.</p>
        <RouterLink to="/planos/novo/importar" class="button button--secondary">
          Importar modelo (JSON)
        </RouterLink>
      </li>
    </ul>

    <section class="section" aria-labelledby="titulo-modelos">
      <h2 id="titulo-modelos" class="section__title">Modelos de plano</h2>
      <ul class="list grid grid--cards">
        <li v-for="item in builtInPlanModels" :key="item.id" class="card option">
          <span v-if="item.status === 'pre-edital'" class="badge badge--warning">Pré-edital</span>
          <span v-else class="badge badge--success">Edital publicado</span>
          <h3 class="option__title">{{ item.model.name }}</h3>
          <p class="muted-text small-text">
            {{ item.model.subjects.length }} Disciplinas ·
            <ExamDate :date="item.model.exam_date" />
          </p>
          <p v-if="item.status === 'pre-edital'" class="field__warning">
            Hipótese baseada em editais anteriores. Pode mudar no edital oficial.
          </p>
          <RouterLink
            :to="`/planos/novo/modelo/${item.id}`"
            class="button button--secondary"
            :aria-label="`Usar modelo ${item.model.name}`"
          >
            Usar modelo
          </RouterLink>
        </li>
      </ul>
    </section>
  </section>
</template>

<style scoped>
.grid--options {
  align-items: stretch;
}

.option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
}

.option p {
  margin: 0;
}

.option .button {
  margin-top: auto;
}

.option p:nth-last-child(2) {
  margin-bottom: var(--space-2);
}

.option__title {
  margin: 0;
  font-size: var(--text-base);
  overflow-wrap: anywhere;
}

.option__icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius);
  background: var(--color-primary-bg);
  color: var(--color-link);
}
</style>
