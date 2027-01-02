<script setup lang="ts">
import { useId } from 'vue';
import AppIcon, { type IconName } from '@/shared/AppIcon.vue';
import { useTheme, type ThemePreference } from '@/shared/useTheme';

defineProps<{ compact?: boolean }>();
const { preference, setPreference } = useTheme();
const name = useId();

const options: { value: ThemePreference; label: string; icon: IconName }[] = [
  { value: 'light', label: 'Claro', icon: 'sun' },
  { value: 'dark', label: 'Escuro', icon: 'moon' },
  { value: 'system', label: 'Sistema', icon: 'monitor' },
];
</script>

<template>
  <fieldset class="theme-switcher" :class="{ 'theme-switcher--compact': compact }">
    <legend class="visually-hidden">Tema</legend>
    <label
      v-for="option in options"
      :key="option.value"
      :title="option.label"
      :class="{ 'is-selected': preference === option.value }"
    >
      <input
        type="radio"
        class="visually-hidden"
        :name="name"
        :value="option.value"
        :checked="preference === option.value"
        @change="setPreference(option.value)"
      />
      <AppIcon :name="option.icon" :size="16" />
      <span :class="{ 'visually-hidden': compact }">{{ option.label }}</span>
    </label>
  </fieldset>
</template>

<style scoped>
.theme-switcher {
  display: flex;
  gap: 2px;
  min-width: 0;
  margin: 0;
  padding: 2px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface-muted);
}

label {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}

label.is-selected {
  background: var(--color-surface);
  color: var(--color-link);
  box-shadow: 0 0 0 1px var(--color-border-strong);
}

label:has(input:focus-visible) {
  outline: 2px solid var(--color-link);
  outline-offset: 1px;
}
</style>
