import { describe, expect, it } from 'vitest';
import { MAX_EXPORT_BYTES, parseExport, summarizeExport } from '@/modules/plans/services/export-rules';
import type { DataExport, ExportedPlan } from '@/modules/plans/types';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = '2026-12-20T10:00:00.123456+00:00';

const plan = (): ExportedPlan => ({
  id: id(1),
  name: 'ANPD',
  exam_date: null,
  is_active: false,
  archived_at: at,
  created_at: at,
  availability: { minutes: [60, 0, 0, 0, 0, 0, 0], block_minutes: 50, review_minutes: 30 },
  review_intervals: [1, 7],
  subjects: [
    {
      id: id(2),
      name: 'Redes',
      weight: 3,
      difficulty: 2,
      is_active: true,
      topics: [{ id: id(3), name: 'OSI', status: 'completed' }],
    },
    { id: id(4), name: 'SQL', weight: 1, difficulty: 1, is_active: false, topics: [] },
  ],
  cycle_items: [
    { id: id(5), subject_id: id(2), round_number: 1, position: 1, duration_minutes: 50, status: 'completed' },
  ],
  study_sessions: [
    {
      id: id(6),
      subject_id: id(2),
      topic_id: id(3),
      cycle_item_id: id(5),
      type: 'review',
      studied_on: '2026-12-20',
      duration_minutes: 30,
      questions_answered: 10,
      questions_correct: 8,
      created_at: at,
    },
  ],
  topic_completions: [{ id: id(7), subject_id: id(2), topic_id: id(3), completed_on: '2026-12-19' }],
  reviews: [
    {
      id: id(8),
      subject_id: id(2),
      topic_id: id(3),
      completion_id: id(7),
      interval_days: 1,
      due_on: '2026-12-20',
      status: 'completed',
      session_id: id(6),
    },
  ],
});

const file = (plans: ExportedPlan[] = [plan()]): DataExport => ({
  format: 'planejador-estudos-ti/export',
  schema_version: 1,
  exported_at: at,
  profile: { timezone: 'America/Manaus' },
  plans,
});

const errorsOf = (change: (p: ExportedPlan) => void) => {
  const p = plan();
  change(p);
  const result = parseExport(JSON.stringify(file([p])));
  return result.valid ? [] : result.errors;
};

describe('validação da Exportação (RF12, RN16, RN28)', () => {
  it('aceita um arquivo completo e resume o conteúdo', () => {
    const result = parseExport(JSON.stringify(file()));
    expect(result).toEqual({ valid: true, data: file() });
    expect(summarizeExport(file())).toEqual({
      plans: 1,
      archived: 1,
      subjects: 2,
      sessions: 1,
      reviews: 1,
    });
  });

  it('recusa conteúdo acima de 20 MB', () => {
    expect(parseExport('a'.repeat(MAX_EXPORT_BYTES + 1))).toEqual({
      valid: false,
      errors: ['O arquivo passa do limite de 20 MB.'],
    });
  });

  it('mostra os 20 primeiros erros e o total restante', () => {
    const result = parseExport(JSON.stringify({ ...file(), plans: Array(23).fill(0) }));
    expect(result.valid ? [] : result.errors).toHaveLength(21);
    expect(result.valid ? '' : result.errors[20]).toBe('E mais 3 erros.');
  });

  it('recusa JSON inválido, Modelo de plano, versão desconhecida e arquivo sem Planos', () => {
    const first = (text: string) => {
      const result = parseExport(text);
      return result.valid ? '' : result.errors[0];
    };
    expect(first('{')).toMatch(/JSON válido/);
    expect(first(JSON.stringify({ schema_version: 1, name: 'X', subjects: [] }))).toMatch(
      /Modelo de plano/,
    );
    expect(first(JSON.stringify({ ...file(), schema_version: 2 }))).toMatch(/Versão/);
    expect(first(JSON.stringify(file([])))).toMatch(/nenhum Plano/);
    expect(first('[]')).not.toBe('');
  });

  it.each<[string, (p: ExportedPlan) => void]>([
    ['nome vazio', (p) => (p.name = '')],
    ['data impossível', (p) => (p.exam_date = '2026-02-30')],
    ['ativo e arquivado', (p) => (p.is_active = true)],
    ['disponibilidade', (p) => (p.availability!.minutes = [10])],
    ['intervalos', (p) => (p.review_intervals = [1, 1])],
    ['peso', (p) => (p.subjects[0].weight = 9)],
    ['disciplina repetida', (p) => (p.subjects[1].name = 'redes')],
    ['id repetido', (p) => (p.subjects[1].id = id(2))],
    ['id inválido', (p) => (p.subjects[1].id = 'x')],
    ['posição repetida', (p) => p.cycle_items.push({ ...p.cycle_items[0], id: id(9) })],
    ['acertos', (p) => (p.study_sessions[0].questions_correct = 11)],
    ['contagem incompleta', (p) => (p.study_sessions[0].questions_answered = null)],
    ['tópico de outra disciplina', (p) => (p.study_sessions[0].subject_id = id(4))],
    ['bloco inexistente', (p) => (p.study_sessions[0].cycle_item_id = id(99))],
    ['conclusão inexistente', (p) => (p.reviews[0].completion_id = id(99))],
    ['revisão repetida', (p) => p.reviews.push({ ...p.reviews[0], id: id(9) })],
    ['lista ausente', (p) => delete (p as Partial<ExportedPlan>).reviews],
  ])('recusa %s', (_, change) => {
    expect(errorsOf(change).length).toBeGreaterThan(0);
  });
});
