import { readonly, ref } from 'vue';

export type ThemePreference = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';

// A chave também é lida por public/theme.js.
const STORAGE_KEY = 'theme';

const preference = ref<ThemePreference>('system');
const resolved = ref<Theme>('light');
let media: MediaQueryList | null = null;

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

function apply() {
  const systemDark = media?.matches ?? false;
  resolved.value =
    preference.value === 'system' ? (systemDark ? 'dark' : 'light') : preference.value;
  document.documentElement.dataset.theme = resolved.value;
}

export function initTheme() {
  media?.removeEventListener('change', apply);
  media = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
  media?.addEventListener('change', apply);
  preference.value = readPreference();
  apply();
}

function setPreference(value: ThemePreference) {
  preference.value = value;
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Sem armazenamento, o tema vale só até recarregar a página.
  }
  apply();
}

export function useTheme() {
  return { preference: readonly(preference), resolved: readonly(resolved), setPreference };
}
