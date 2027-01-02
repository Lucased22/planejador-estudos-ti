import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import PlanModelView from '@/modules/plans/views/PlanModelView.vue';

const createFromModel = vi.fn();
vi.mock('@/infrastructure/supabase', () => ({
  getPlanService: () => ({ list: async () => [], createFromModel }),
  getAuthService: () => ({}),
}));

const json = JSON.stringify({
  schema_version: 1,
  name: 'Concurso X',
  exam_date: '2020-01-10',
  subjects: [
    { name: 'Redes', weight: 4, difficulty: 3, topics: ['OSI', 'DNS'] },
    { name: 'SQL', weight: 2, difficulty: 1, topics: ['Join'] },
  ],
});

async function open(path = '/planos/novo/importar') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/planos/novo/importar', component: PlanModelView },
      { path: '/planos/novo/modelo/:modelId', component: PlanModelView },
      { path: '/:any(.*)*', component: { template: '<div />' } },
    ],
  });
  await router.push(path);
  const wrapper = mount(PlanModelView, { global: { plugins: [router, createPinia()] } });
  await flushPromises();
  return { wrapper, router };
}

async function click(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(label));
  if (!button) throw new Error(`Botão "${label}" não encontrado.`);
  await button.trigger('click');
  await flushPromises();
}

async function preview(text = json) {
  const opened = await open();
  await opened.wrapper.get('#campo-json').setValue(text);
  await opened.wrapper.get('form').trigger('submit');
  return opened;
}

describe('prévia do Modelo de plano (RF14, RF15, RN14)', () => {
  beforeEach(() => {
    createFromModel.mockReset();
    createFromModel.mockImplementation(async (id: string) => ({
      id,
      name: 'Concurso X',
      examDate: null,
      isActive: true,
      version: 1,
    }));
  });

  it('mostra a prévia e só grava após a confirmação', async () => {
    const { wrapper, router } = await preview();
    const text = wrapper.text();
    expect(text).toContain('Concurso X');
    expect(text).toContain('2 Disciplinas e 3 Tópicos');
    expect(text).toContain('Peso 4 · Dificuldade 3 · 2 Tópicos');
    expect(text).toContain('já passou');
    expect(createFromModel).not.toHaveBeenCalled();

    await wrapper.get('#campo-previa-data').setValue('2099-02-03');
    expect(wrapper.text()).not.toContain('já passou');
    await click(wrapper, 'Criar Plano');

    expect(createFromModel).toHaveBeenCalledTimes(1);
    const [id, model] = createFromModel.mock.calls[0];
    expect(model.exam_date).toBe('2099-02-03');
    expect(router.currentRoute.value.path).toBe(`/planos/${id}/disciplinas`);
  });

  it('reaproveita o mesmo id ao tentar de novo após falha', async () => {
    createFromModel.mockRejectedValueOnce(new Error('Não foi possível criar o Plano.'));
    const { wrapper } = await preview();
    await click(wrapper, 'Criar Plano');
    expect(wrapper.get('[role="alert"]').text()).toContain('Não foi possível criar o Plano.');
    expect(wrapper.get('#campo-previa-data').attributes('disabled')).toBeDefined();
    expect(wrapper.findAll('button').map((b) => b.text())).not.toContain('Voltar');
    await click(wrapper, 'Tentar novamente');

    expect(createFromModel).toHaveBeenCalledTimes(2);
    expect(createFromModel.mock.calls[1][0]).toBe(createFromModel.mock.calls[0][0]);
  });

  it('lista os erros e preserva o texto ao voltar da prévia', async () => {
    const { wrapper } = await preview('{}');
    expect(wrapper.findAll('[role="alert"] li').length).toBeGreaterThan(1);

    await wrapper.get('#campo-json').setValue(json);
    await wrapper.get('form').trigger('submit');
    await click(wrapper, 'Voltar');
    expect((wrapper.get('#campo-json').element as HTMLTextAreaElement).value).toBe(json);
  });

  it('lê um arquivo .json', async () => {
    const { wrapper } = await open();
    const input = wrapper.get('#campo-arquivo');
    const file = new File([json], 'modelo.json', { type: 'application/json' });
    Object.defineProperty(input.element, 'files', { value: [file] });
    await input.trigger('change');
    await flushPromises();
    expect(wrapper.text()).toContain('2 Disciplinas e 3 Tópicos');
  });

  it('copia o prompt preenchido', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { wrapper } = await open();
    await wrapper.get('#campo-prompt-concurso').setValue('TRT');
    await click(wrapper, 'Copiar prompt');
    expect(writeText.mock.calls[0][0]).toContain('Concurso: TRT');
    expect(wrapper.text()).toContain('Prompt copiado.');
  });

  it('abre a prévia do modelo embutido e avisa sobre pré-edital', async () => {
    const anpd = await open('/planos/novo/modelo/anpd-2026-cargo-4');
    expect(anpd.wrapper.text()).toContain('16 Disciplinas');
    expect(anpd.wrapper.text()).not.toContain('Pré-edital');

    const tjam = await open('/planos/novo/modelo/tjam-2027-pre-edital-analista-sistemas');
    expect(tjam.wrapper.text()).toContain('Pré-edital');
    expect(createFromModel).not.toHaveBeenCalled();
  });
});
