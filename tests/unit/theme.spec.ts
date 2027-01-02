import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import ThemeSwitcher from '@/shared/ThemeSwitcher.vue';
import { initTheme } from '@/shared/useTheme';

function mockSystem(dark: boolean) {
  const listeners = new Set<() => void>();
  const media = {
    matches: dark,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', () => media);
  return (next: boolean) => {
    media.matches = next;
    listeners.forEach((fn) => fn());
  };
}

const applied = () => document.documentElement.dataset.theme;

describe('tema da interface', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('segue o sistema por padrão e acompanha mudanças', () => {
    const change = mockSystem(true);
    initTheme();
    expect(applied()).toBe('dark');
    change(false);
    expect(applied()).toBe('light');
  });

  it('aplica a escolha, guarda no navegador e ignora o sistema', async () => {
    const change = mockSystem(false);
    initTheme();
    const wrapper = mount(ThemeSwitcher);
    await wrapper.get('input[value="dark"]').setValue(true);
    expect(applied()).toBe('dark');

    change(false);
    initTheme();
    expect(applied()).toBe('dark');
    expect((mount(ThemeSwitcher).get('input[value="dark"]').element as HTMLInputElement).checked).toBe(true);

    await wrapper.get('input[value="system"]').setValue(true);
    expect(applied()).toBe('light');
  });
});
