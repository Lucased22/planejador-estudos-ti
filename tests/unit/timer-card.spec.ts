import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia } from 'pinia';
import TimerCard from '@/modules/study-sessions/components/TimerCard.vue';
import type { StudyTimer } from '@/modules/study-sessions/types';

const service = {
  load: vi.fn(),
  loadContext: vi.fn(),
  start: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  finish: vi.fn(),
  discard: vi.fn(),
};
vi.mock('@/infrastructure/supabase', () => ({
  getTimerService: () => service,
  getAuthService: () => ({}),
}));

const topic = { id: 't1', name: 'OSI', status: 'pending', version: 1 };
const block = { id: 'b1', subjectId: 's1', minutes: 40, status: 'pending', version: 3 };
let wrapper: VueWrapper;

async function open(minutes: number, running = true) {
  const timer: StudyTimer = {
    id: 'timer',
    planId: 'p1',
    subjectId: 's1',
    blockId: 'b1',
    blockMinutes: 40,
    startedAt: running ? Date.now() - minutes * 60_000 : null,
    accumulatedSeconds: running ? 0 : minutes * 60,
    createdAt: Date.now() - minutes * 60_000,
    clockOffset: 0,
    version: 1,
  };
  let current: StudyTimer | null = timer;
  service.load.mockImplementation(async () => current);
  service.pause.mockImplementation(async () => {
    current = { ...timer, startedAt: null, accumulatedSeconds: minutes * 60, version: 2 };
  });
  service.resume.mockImplementation(async () => {
    current = { ...timer, startedAt: Date.now(), accumulatedSeconds: minutes * 60, version: 3 };
  });
  service.finish.mockImplementation(async () => {
    current = null;
  });
  wrapper = mount(TimerCard, { props: { planId: 'p1' }, global: { plugins: [createPinia()] } });
  await flushPromises();
}

async function click(label: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(label));
  if (!button) throw new Error(`Botão "${label}" não encontrado.`);
  await button.trigger('click');
  await flushPromises();
}

const minutesField = () => wrapper.get<HTMLInputElement>('#sessao-minutos');

describe('finalização do Cronômetro (RF07, RN06, RN13)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    service.loadContext.mockResolvedValue({
      subjects: [{ id: 's1', name: 'Redes', weight: 3, difficulty: 2, isActive: true, version: 1, topics: [topic] }],
      timedBlock: { block, subjectName: 'Redes', topic, type: 'theory' },
    });
  });
  afterEach(() => wrapper.unmount());

  it('pede confirmação antes de encerrar antes da duração do Bloco', async () => {
    await open(25);
    await click('Finalizar');
    expect(wrapper.text()).toContain('Faltam 00:15:00');
    expect(service.pause).not.toHaveBeenCalled();

    await click('Continuar estudando');
    expect(wrapper.text()).not.toContain('Faltam 00:15:00');
    expect(service.pause).not.toHaveBeenCalled();

    await click('Finalizar');
    await click('Encerrar agora');
    expect(minutesField().element.value).toBe('25');
    await wrapper.get('input[value="keep"]').setValue(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    const [timer, input, link] = service.finish.mock.calls[0];
    expect(timer.version).toBe(2);
    expect(input).toMatchObject({ minutes: 25, topicId: 't1' });
    expect(link).toEqual({ id: 'b1', version: 3, keepRemainder: true });
    expect(wrapper.text()).toContain('Sessão registrada.');
  });

  it('cumprida a duração, segue direto e grava o tempo real', async () => {
    await open(45);
    await click('Finalizar');
    expect(wrapper.text()).not.toContain('Encerrar agora');
    expect(minutesField().element.value).toBe('45');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(service.finish.mock.calls[0][1].minutes).toBe(45);
  });

  it('acima do dobro do Bloco, exige confirmar ou corrigir o tempo', async () => {
    await open(300, false);
    await click('Finalizar');
    expect(wrapper.text()).toContain('Confirme o tempo realmente estudado');
    expect(minutesField().element.value).toBe('');
    await wrapper.get('form').trigger('submit');
    expect(service.finish).not.toHaveBeenCalled();

    await click('Usar 300 min');
    expect(minutesField().element.value).toBe('300');
    await minutesField().setValue(50);
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(service.finish.mock.calls[0][1].minutes).toBe(50);
  });
});
