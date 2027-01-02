<script setup lang="ts">
import ExamDate from '../components/ExamDate.vue';
import { builtInPlanModels } from '../models/built-in-plan-models';
</script>

<template>
  <section class="card" aria-labelledby="titulo-novo-plano">
    <h1 id="titulo-novo-plano" class="card__title">Novo Plano</h1>
    <p class="card__subtitle">Escolha como começar.</p>

    <ul class="plan-list">
      <li class="plan-item">
        <div class="plan-item__info">
          <p class="plan-name">Plano em branco</p>
          <p class="muted-text">Cadastre Disciplinas e Tópicos manualmente.</p>
        </div>
        <RouterLink to="/planos/novo/em-branco" class="button button--primary">
          Plano em branco
        </RouterLink>
      </li>
      <li class="plan-item">
        <div class="plan-item__info">
          <p class="plan-name">Importar modelo</p>
          <p class="muted-text">Use um JSON gerado por uma IA ou salvo em arquivo.</p>
        </div>
        <RouterLink to="/planos/novo/importar" class="button button--secondary">
          Importar modelo (JSON)
        </RouterLink>
      </li>
    </ul>

    <section class="model-section" aria-labelledby="titulo-modelos">
      <h2 id="titulo-modelos" class="model-section__title">Modelos de plano</h2>
      <ul class="plan-list">
        <li v-for="item in builtInPlanModels" :key="item.id" class="plan-item">
          <div class="plan-item__info">
            <p class="plan-name">
              {{ item.model.name }}
              <span v-if="item.status === 'pre-edital'" class="status-badge status-badge--warning">
                Pré-edital
              </span>
              <span v-else class="status-badge status-badge--completed">Edital publicado</span>
            </p>
            <p class="muted-text">
              {{ item.model.subjects.length }} Disciplinas ·
              <ExamDate :date="item.model.exam_date" />
            </p>
            <p v-if="item.status === 'pre-edital'" class="field__warning">
              Hipótese baseada em editais anteriores. Pode mudar no edital oficial.
            </p>
          </div>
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

    <div class="actions-row model-section">
      <RouterLink to="/planos" class="button button--secondary">Cancelar</RouterLink>
    </div>
  </section>
</template>
