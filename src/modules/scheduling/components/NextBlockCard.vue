<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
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

const total = computed(() => data.value.round?.blocks.length ?? 0);
const done = computed(() => total.value - remaining.value);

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
  <section class="card card--highlight" aria-labelledby="titulo-proximo-bloco">
    <h2 id="titulo-proximo-bloco" class="eyebrow">Próximo Bloco</h2>
    <LoadState :loaded="loaded" :error="loadError" @retry="reload" />
    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <SaveFeedback :saving="saving" :success="success" />

    <template v-if="loaded">
      <template v-if="next && data.round">
        <p class="headline">{{ next.subjectName }}</p>
        <p v-if="next.topic" class="wrap-text next-block__topic">{{ next.topic.name }}</p>
        <p class="actions-row next-block__meta">
          <span class="badge badge--primary">{{ SUGGESTED_TYPE_LABELS[next.type] }}</span>
          <span class="badge numeric">
            <AppIcon name="clock" :size="13" />{{ next.block.minutes }} min
          </span>
        </p>
        <div class="next-block__progress">
          <p class="field__hint">
            Volta {{ data.round.number }} ·
            {{ remaining === 1 ? 'falta 1 Bloco' : `faltam ${remaining} Blocos` }}
          </p>
          <div
            class="progress"
            role="progressbar"
            aria-label="Progresso da Volta"
            aria-valuemin="0"
            :aria-valuemax="total"
            :aria-valuenow="done"
            :aria-valuetext="`${done} de ${total} Blocos concluídos`"
          >
            <span :style="{ width: `${(done / total) * 100}%` }"></span>
          </div>
        </div>
        <div class="actions-row">
          <button
            type="button"
            class="button button--primary"
            :aria-disabled="saving || starting"
            @click="!saving && !starting && emit('start', next.block.id)"
          >
            <AppIcon name="play" :size="16" />Iniciar Cronômetro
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
            class="button button--ghost"
            :aria-disabled="saving || starting"
            @click="skip"
          >
            Pular Bloco
          </button>
        </div>
        <template v-if="remaining > 1 && !starting">
          <details class="disclosure next-block__order">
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

<style scoped>
.next-block__topic {
  margin: var(--space-1) 0 0;
}

.next-block__meta {
  margin: var(--space-3) 0 0;
}

.next-block__meta .badge {
  margin: 0;
}

.next-block__progress {
  display: grid;
  gap: var(--space-2);
  margin: var(--space-5) 0;
}

.next-block__order {
  margin-top: var(--space-4);
  border-top: 1px solid var(--color-border);
}
</style>
