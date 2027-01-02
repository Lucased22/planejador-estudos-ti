<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { captchaSiteKey } from '../services/auth-features';

interface Turnstile {
  render(element: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const token = defineModel<string>({ default: '' });
const sitekey = captchaSiteKey();
const container = ref<HTMLElement | null>(null);
const failed = ref(false);
let widget: string | null = null;

function load(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error()));
    script.onerror = () => {
      script.remove();
      reject(new Error());
    };
    document.head.append(script);
  });
}

async function mount() {
  if (!sitekey) return;
  failed.value = false;
  try {
    const api = await load();
    if (!container.value) return;
    if (widget) api.remove(widget);
    widget = api.render(container.value, {
      sitekey,
      language: 'pt-br',
      size: container.value.clientWidth && container.value.clientWidth < 300 ? 'compact' : 'flexible',
      theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
      callback: (value: string) => (token.value = value),
      'expired-callback': () => (token.value = ''),
      'error-callback': () => {
        token.value = '';
        failed.value = true;
      },
    });
  } catch {
    failed.value = true;
  }
}

/** Cada token vale para uma única tentativa. */
function reset() {
  token.value = '';
  if (widget) window.turnstile?.reset(widget);
}

onMounted(mount);
onBeforeUnmount(() => {
  if (widget) window.turnstile?.remove(widget);
});
defineExpose({ reset });
</script>

<template>
  <div v-if="sitekey">
    <ErrorAlert
      v-if="failed"
      message="Não foi possível carregar a verificação de segurança."
      :retry="mount"
    />
    <div ref="container" aria-label="Verificação de segurança" role="group"></div>
  </div>
</template>
