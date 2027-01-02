<script setup lang="ts">
import AppIcon from '@/shared/AppIcon.vue';
import SaveFeedback from '@/shared/SaveFeedback.vue';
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
  <div v-if="!hideFeedback" class="feedback--sticky">
    <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
    <SaveFeedback :saving="saving" :success="success" />
  </div>
  <button
    v-if="allowSkip && pending.length > 1"
    type="button"
    class="button button--secondary button--sm"
    :aria-disabled="saving"
    @click="skip"
  >
    Pular próximo Bloco
  </button>
  <ol ref="list" class="list order">
    <li v-for="(block, index) in pending" :key="block.id">
      <span class="order__number numeric">{{ index + 1 }}</span>
      <span class="order__name">
        {{ names.get(block.subjectId) }}
        <span class="muted-text small-text">· {{ block.minutes }} min</span>
      </span>
      <button
        type="button"
        class="button button--ghost button--sm button--icon"
        title="Subir"
        :data-move="`${block.id}-1`"
        :aria-disabled="saving || index === 0"
        :aria-label="`Subir Bloco ${index + 1}: ${names.get(block.subjectId)}`"
        @click="move(block, -1)"
      >
        <AppIcon name="up" />
      </button>
      <button
        type="button"
        class="button button--ghost button--sm button--icon"
        title="Descer"
        :data-move="`${block.id}1`"
        :aria-disabled="saving || index === pending.length - 1"
        :aria-label="`Descer Bloco ${index + 1}: ${names.get(block.subjectId)}`"
        @click="move(block, 1)"
      >
        <AppIcon name="down" />
      </button>
    </li>
  </ol>
</template>

<style scoped>
.order {
  margin: var(--space-3) 0 0;
}

.order li {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) 0;
  border-top: 1px solid var(--color-border);
}

.order__number {
  flex: none;
  min-width: 2rem;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.order__name {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.order .button[aria-disabled='true'] {
  opacity: 0.3;
}
</style>
