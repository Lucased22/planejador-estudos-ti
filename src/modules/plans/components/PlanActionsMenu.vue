<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId } from 'vue';
import AppIcon from '@/shared/AppIcon.vue';
import type { Plan } from '../types';

const props = defineProps<{ plan: Plan; disabled: boolean }>();
const emit = defineEmits<{ archive: [] }>();
const id = useId();
const open = ref(false);
const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);

const links = [
  { path: 'sessoes', label: 'Sessões', icon: 'clock' },
  { path: 'revisoes', label: 'Revisões', icon: 'review' },
  { path: 'editar', label: 'Editar', icon: 'edit' },
] as const;
const describe = (path: string, label: string) =>
  `${label} ${path === 'editar' ? '' : 'de '}${props.plan.name}`;

function onOutside(event: Event) {
  if (!root.value?.contains(event.target as Node)) close();
}

function close(restoreFocus = false) {
  open.value = false;
  document.removeEventListener('pointerdown', onOutside);
  if (restoreFocus) trigger.value?.focus();
}

async function toggle() {
  if (open.value) return close();
  open.value = true;
  document.addEventListener('pointerdown', onOutside);
  await nextTick();
  root.value?.querySelector<HTMLElement>('.menu__list a')?.focus();
}

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  if (next && !root.value?.contains(next)) close();
}

function archive() {
  close();
  emit('archive');
}

onBeforeUnmount(() => close());
</script>

<template>
  <div ref="root" class="menu" @keydown.esc="open && close(true)" @focusout="onFocusOut">
    <button
      ref="trigger"
      type="button"
      class="button button--secondary button--icon"
      :data-action="plan.id"
      :aria-expanded="open"
      :aria-controls="id"
      :aria-label="`Mais ações de ${plan.name}`"
      title="Mais ações"
      @click="toggle"
    >
      <AppIcon name="more" />
    </button>
    <ul v-if="open" :id="id" class="list menu__list">
      <li v-for="link in links" :key="link.path">
        <RouterLink
          :to="`/planos/${plan.id}/${link.path}`"
          class="menu__item"
          :aria-label="describe(link.path, link.label)"
        >
          <AppIcon :name="link.icon" :size="16" />{{ link.label }}
        </RouterLink>
      </li>
      <li>
        <button
          type="button"
          class="menu__item"
          :disabled="disabled"
          :aria-label="`Arquivar ${plan.name}`"
          @click="archive"
        >
          <AppIcon name="archive" :size="16" />Arquivar
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.menu {
  position: relative;
}

.menu__list {
  position: absolute;
  right: 0;
  top: calc(100% + var(--space-1));
  z-index: 20;
  min-width: 180px;
  padding: var(--space-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  box-shadow: var(--shadow-md);
}

.menu__item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-height: var(--control-height);
  padding: 0 var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--color-text);
  font-size: var(--text-sm);
  text-decoration: none;
  cursor: pointer;
}

.menu__item:hover:not(:disabled) {
  background: var(--color-surface-muted);
}

.menu__item:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
