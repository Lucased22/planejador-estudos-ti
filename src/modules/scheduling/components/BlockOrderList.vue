<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import type { Subject } from '@/modules/subjects/types';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import type { BlockOrder } from '../composables/useBlockOrder';
import { moveBlock, pendingBlocks, skipBlock } from '../services/block-rules';
import type { CycleBlock, CycleRound } from '../types';

const props = defineProps<{
  round: CycleRound;
  subjects: Subject[];
  order: BlockOrder;
  hideFeedback?: boolean;
  allowSkip?: boolean;
}>();

const { saving, failure, success, reorder } = props.order;
const list = ref<HTMLElement | null>(null);
const pending = computed(() => pendingBlocks(props.round.blocks));
const names = computed(() => new Map(props.subjects.map((s) => [s.id, s.name])));

async function move(block: CycleBlock, offset: -1 | 1) {
  const target = pending.value.indexOf(block) + offset;
  if (saving.value || target < 0 || target >= pending.value.length) return;
  const name = names.value.get(block.subjectId);
  await reorder(
    props.round.number,
    moveBlock(pending.value, block.id, offset),
    `${name} agora é o Bloco ${target + 1}.`,
  );
  await nextTick();
  list.value?.querySelector<HTMLElement>(`[data-move="${block.id}${offset}"]`)?.focus();
}

function skip() {
  const [first] = pending.value;
  void reorder(
    props.round.number,
    skipBlock(pending.value, first.id),
    `O Bloco de ${names.value.get(first.subjectId)} foi para o fim da Volta.`,
  );
}
</script>

<template>
  <div v-if="!hideFeedback" class="subject-feedback">
    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <div v-if="saving" class="alert plans-feedback subject-feedback__saving" role="status">
      Salvando...
    </div>
    <div v-else-if="success" class="alert alert--success plans-feedback" role="status">
      {{ success }}
    </div>
  </div>
  <button
    v-if="allowSkip && pending.length > 1"
    type="button"
    class="button button--secondary"
    :aria-disabled="saving"
    @click="skip"
  >
    Pular próximo Bloco
  </button>
  <ol ref="list" class="topic-list cycle-order">
    <li v-for="(block, index) in pending" :key="block.id">
      <div class="topic-item">
        <span class="topic-item__name">
          {{ names.get(block.subjectId) }}
          <span class="muted-text">· {{ block.minutes }} min</span>
        </span>
        <div class="actions-row topic-item__actions">
          <button
            type="button"
            class="button button--secondary"
            :data-move="`${block.id}-1`"
            :aria-disabled="saving || index === 0"
            :aria-label="`Subir Bloco ${index + 1}: ${names.get(block.subjectId)}`"
            @click="move(block, -1)"
          >
            Subir
          </button>
          <button
            type="button"
            class="button button--secondary"
            :data-move="`${block.id}1`"
            :aria-disabled="saving || index === pending.length - 1"
            :aria-label="`Descer Bloco ${index + 1}: ${names.get(block.subjectId)}`"
            @click="move(block, 1)"
          >
            Descer
          </button>
        </div>
      </div>
    </li>
  </ol>
</template>
