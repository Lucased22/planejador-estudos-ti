<script setup lang="ts">
import { computed } from 'vue';
import { getSchedulingService, getSubjectService } from '@/infrastructure/supabase';
import type { Subject } from '@/modules/subjects/types';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import LoadState from '@/shared/LoadState.vue';
import { useRemoteData } from '@/shared/useRemoteData';
import { useBlockOrder } from '../composables/useBlockOrder';
import {
  ROUND_BLOCKED,
  SUGGESTED_TYPE_LABELS,
  nextBlock,
  pendingBlocks,
  skipBlock,
} from '../services/block-rules';
import type { CycleRound } from '../types';
import BlockOrderList from './BlockOrderList.vue';

const props = defineProps<{ planId: string; starting?: boolean }>();
const emit = defineEmits<{ start: [blockId: string] }>();

const { data, loaded, loadError, reload } = useRemoteData<{
  round: CycleRound | null;
  subjects: Subject[];
}>(
  async () => {
    const [{ round }, subjects] = await Promise.all([
      getSchedulingService().loadCurrent(props.planId),
      getSubjectService().listByPlan(props.planId),
    ]);
    return { round, subjects };
  },
  { round: null, subjects: [] },
  'Não foi possível carregar o próximo Bloco.',
);
const order = useBlockOrder(() => props.planId, reload);
const { saving, failure, success, reorder } = order;

const next = computed(() => nextBlock(data.value.round?.blocks ?? [], data.value.subjects));
const remaining = computed(() => pendingBlocks(data.value.round?.blocks ?? []).length);

function skip() {
  if (!next.value || !data.value.round || props.starting) return;
  const { block, subjectName } = next.value;
  void reorder(
    data.value.round.number,
    skipBlock(data.value.round.blocks, block.id),
    `O Bloco de ${subjectName} foi para o fim da Volta.`,
  );
}
</script>

<template>
  <section class="card card--stacked" aria-labelledby="titulo-proximo-bloco">
    <h2 id="titulo-proximo-bloco" class="card__title">Próximo Bloco</h2>
    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />
    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <div v-if="saving" class="alert plans-feedback subject-feedback__saving" role="status">
      Salvando...
    </div>
    <div v-else-if="success" class="alert alert--success plans-feedback" role="status">
      {{ success }}
    </div>

    <template v-if="loaded">
      <template v-if="next && data.round">
        <p class="next-block__subject">{{ next.subjectName }}</p>
        <p v-if="next.topic" class="next-block__topic">{{ next.topic.name }}</p>
        <p class="muted-text">
          {{ SUGGESTED_TYPE_LABELS[next.type] }} · {{ next.block.minutes }} min
        </p>
        <p class="field__hint next-block__progress">
          Volta {{ data.round.number }} ·
          {{ remaining === 1 ? 'falta 1 Bloco' : `faltam ${remaining} Blocos` }}
        </p>
        <div class="actions-row">
          <button
            type="button"
            class="button button--primary"
            :aria-disabled="saving || starting"
            @click="!saving && !starting && emit('start', next.block.id)"
          >
            Iniciar Cronômetro
          </button>
          <RouterLink
            v-if="!saving"
            :to="`/planos/${planId}/sessoes?bloco=${next.block.id}`"
            class="button button--secondary"
          >
            Registrar Sessão
          </RouterLink>
          <button
            v-if="remaining > 1"
            type="button"
            class="button button--secondary"
            :aria-disabled="saving || starting"
            @click="skip"
          >
            Pular Bloco
          </button>
        </div>
        <template v-if="remaining > 1 && !starting">
          <details class="subject-card__topics">
            <summary>Reordenar Blocos</summary>
            <BlockOrderList
              :order="order" hide-feedback
              :round="data.round"
              :subjects="data.subjects"
            />
          </details>
        </template>
      </template>
      <template v-else>
        <p v-if="data.round">
          Você concluiu a Volta {{ data.round.number }}. {{ ROUND_BLOCKED }}
        </p>
        <p v-else>Informe sua Disponibilidade e gere o Ciclo para ver o próximo Bloco.</p>
        <RouterLink :to="`/planos/${planId}/ciclo`" class="button button--primary">
          {{ data.round ? 'Abrir Disponibilidade e Ciclo' : 'Gerar Ciclo' }}
        </RouterLink>
      </template>
    </template>
  </section>
</template>
