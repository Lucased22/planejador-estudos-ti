import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import AppNavigation from '@/app/components/AppNavigation.vue';
import PlanTabs from '@/app/components/PlanTabs.vue';
import PlanActionsMenu from '@/modules/plans/components/PlanActionsMenu.vue';
import { usePlanNavStore } from '@/modules/plans/stores/usePlanNavStore';
import type { Plan } from '@/modules/plans/types';

const service = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('@/infrastructure/supabase', () => ({ getPlanService: () => service }));

const plan = (id: string, isActive: boolean): Plan => ({
  id,
  name: `Plano ${id}`,
  examDate: null,
  isActive,
  version: 1,
});

const Shell = defineComponent(() => () => [
  h(AppNavigation, { busy: false }),
  h(PlanTabs),
]);

async function open(path: string, plans: Plan[]) {
  const pinia = createPinia();
  setActivePinia(pinia);
  service.list.mockResolvedValue(plans);
  await usePlanNavStore().refresh();
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:rest(.*)*', component: { template: '<div />' } }],
  });
  await router.push(path);
  const wrapper = mount(Shell, { attachTo: document.body, global: { plugins: [pinia, router] } });
  return { wrapper, router };
}

const links = (wrapper: VueWrapper, label: string) =>
  wrapper.findAll(`nav[aria-label="${label}"] a`).map((a) => a.attributes('href'));

describe('navegação (RNF01)', () => {
  beforeEach(() => {
    service.list.mockReset();
    document.body.innerHTML = '';
  });

  it('mostra atalhos do Plano ativo e os atualiza na troca', async () => {
    const { wrapper } = await open('/', [plan('a', true), plan('b', false)]);
    expect(links(wrapper, 'Navegação principal')).toContain('/planos/a/previsao');
    expect(wrapper.text()).toContain('Plano a');

    usePlanNavStore().sync([plan('a', false), plan('b', true)]);
    await flushPromises();
    expect(links(wrapper, 'Navegação principal')).toContain('/planos/b/sessoes');
    expect(links(wrapper, 'Navegação principal')).not.toContain('/planos/a/sessoes');
  });

  it('oculta os atalhos sem Plano ativo', async () => {
    const { wrapper } = await open('/', [plan('a', false)]);
    expect(links(wrapper, 'Navegação principal')).toEqual(['/', '/painel', '/planos']);
    expect(links(wrapper, 'Atalhos')).toContain('/planos');
  });

  it('oferece abas em Plano inativo, sem Previsão', async () => {
    const { wrapper } = await open('/planos/b/ciclo', [plan('a', true), plan('b', false)]);
    const tabs = links(wrapper, 'Seções do Plano');
    expect(tabs).toContain('/planos/b/revisoes');
    expect(tabs).not.toContain('/planos/b/previsao');
  });

  it('abre o menu Mais e devolve o foco ao fechar com Esc', async () => {
    const { wrapper } = await open('/', []);
    const toggle = wrapper.get('button[aria-controls="menu-principal"]');
    await toggle.trigger('click');
    await flushPromises();
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Fechar menu');

    await wrapper.get('#menu-principal').trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle.element);
  });

  it('permite recarregar os atalhos depois de uma falha', async () => {
    const { wrapper } = await open('/', []);
    service.list.mockRejectedValueOnce(new Error('falha'));
    await usePlanNavStore().refresh();
    await flushPromises();
    service.list.mockResolvedValue([plan('a', true)]);
    await wrapper.get('nav button').trigger('click');
    await flushPromises();
    expect(links(wrapper, 'Navegação principal')).toContain('/planos/a/ciclo');
  });

  it('agrupa ações secundárias do Plano em um menu', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:rest(.*)*', component: { template: '<div />' } }],
    });
    const wrapper = mount(PlanActionsMenu, {
      attachTo: document.body,
      props: { plan: plan('a', true), disabled: false },
      global: { plugins: [router] },
    });
    expect(wrapper.find('a').exists()).toBe(false);
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(document.activeElement?.getAttribute('href')).toBe('/planos/a/sessoes');
    await wrapper.get('button[aria-label="Arquivar Plano a"]').trigger('click');
    expect(wrapper.emitted('archive')).toHaveLength(1);
  });
});
