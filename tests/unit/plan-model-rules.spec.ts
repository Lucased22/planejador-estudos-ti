import { describe, expect, it } from 'vitest';
import doc from '../../docs/modelo-de-plano.md?raw';
import { builtInPlanModels } from '@/modules/plans/models/built-in-plan-models';
import { MAX_PLAN_MODEL_BYTES, parsePlanModel } from '@/modules/plans/services/plan-model-rules';
import { buildPlanModelPrompt } from '@/modules/plans/services/plan-model-prompt';

const TODAY = '2027-01-01';
const subject = (changes: Record<string, unknown> = {}) => ({
  name: 'Redes',
  weight: 3,
  difficulty: 2,
  topics: ['Modelo OSI', 'TCP/IP'],
  ...changes,
});
const model = (changes: Record<string, unknown> = {}) => ({
  schema_version: 1,
  name: 'Concurso X',
  exam_date: '2027-04-18',
  subjects: [subject()],
  ...changes,
});
const parse = (value: unknown) => parsePlanModel(JSON.stringify(value), TODAY);

function errorsOf(value: unknown): string[] {
  const result = parse(value);
  if (result.valid) throw new Error('Esperava erros de validação.');
  return result.errors;
}

const many = <T>(count: number, make: (index: number) => T) =>
  Array.from({ length: count }, (_, index) => make(index));

describe('validação do Modelo de plano (RF15, RN14)', () => {
  it('aceita JSON válido, com ou sem marcação de bloco de código', () => {
    const json = JSON.stringify(model(), null, 2);
    for (const text of [json, `\`\`\`json\n${json}\n\`\`\``, `\n\`\`\`\r\n${json}\r\n\`\`\`\n`]) {
      expect(parsePlanModel(text, TODAY)).toEqual({ valid: true, model: model(), warnings: [] });
    }
  });

  it('informa texto vazio, JSON inválido e conteúdo que não é objeto', () => {
    expect(parsePlanModel('  ', TODAY)).toEqual({
      valid: false,
      errors: ['Cole o JSON do Modelo de plano ou envie um arquivo .json.'],
    });
    expect(parsePlanModel('{"name": }', TODAY)).toEqual({
      valid: false,
      errors: ['O texto não é um JSON válido. Confira se ele foi copiado por inteiro.'],
    });
    expect(errorsOf([])).toEqual(['O JSON deve conter um objeto com os dados do Modelo de plano.']);
  });

  it('recusa texto acima de 10 MB, contando bytes', () => {
    const tooLarge = { valid: false, errors: ['O Modelo de plano passa do limite de 10 MB.'] };
    expect(parsePlanModel('a'.repeat(MAX_PLAN_MODEL_BYTES + 1), TODAY)).toEqual(tooLarge);
    expect(parsePlanModel('ç'.repeat(MAX_PLAN_MODEL_BYTES / 2 + 1), TODAY)).toEqual(tooLarge);
    const json = JSON.stringify(model());
    expect(parsePlanModel(json.padEnd(MAX_PLAN_MODEL_BYTES), TODAY).valid).toBe(true);
  });

  it('mostra os 20 primeiros erros e o total restante', () => {
    const errors = errorsOf(model({ subjects: [subject({ topics: many(25, () => '') })] }));
    expect(errors).toHaveLength(21);
    expect(errors[19]).toContain('Tópico 20');
    expect(errors[20]).toBe('E mais 5 erros.');
  });

  it('recusa rapidamente uma marcação de código sem fechamento', () => {
    expect(parsePlanModel('```' + ' '.repeat(200_000) + 'x', TODAY).valid).toBe(false);
  });

  it('lista os erros de uma vez, indicando a Disciplina', () => {
    expect(
      errorsOf(
        model({
          schema_version: 2,
          name: '',
          exam_date: '2027-02-30',
          subjects: [subject({ weight: 6, difficulty: 1.5 }), subject({ name: 'SQL', topics: [] })],
        }),
      ),
    ).toEqual([
      'A versão do formato (schema_version) deve ser 1.',
      'Informe o nome do Plano.',
      'A data da prova deve ser uma data válida no formato AAAA-MM-DD, ou null.',
      'Disciplina 1 (Redes): O peso deve ser um número inteiro de 1 a 5.',
      'Disciplina 1 (Redes): A dificuldade deve ser um número inteiro de 1 a 3.',
      'Disciplina 2 (SQL): A Disciplina precisa ter pelo menos um Tópico.',
    ]);
  });

  it('recusa nome de Disciplina repetido sem diferenciar maiúsculas', () => {
    expect(errorsOf(model({ subjects: [subject(), subject({ name: ' REDES ' })] }))).toEqual([
      'Disciplina 2 (REDES): Já existe outra Disciplina com este nome.',
    ]);
  });

  it('aceita os limites máximos e recusa o que passa deles', () => {
    const long = 'a'.repeat(200);
    const tooLong = 'a'.repeat(201);
    const topics = many(150, (index) => `T${index}`);
    const subjects = many(40, (index) => subject({ name: `D${index}` }));
    expect(parse(model({ name: long, subjects })).valid).toBe(true);
    expect(parse(model({ subjects: [subject({ name: long, topics: [long, ...topics.slice(1)] })] })).valid).toBe(true);

    expect(errorsOf(model({ name: tooLong }))).toEqual([
      'O nome do Plano deve ter no máximo 200 caracteres.',
    ]);
    expect(errorsOf(model({ subjects: [] }))).toEqual([
      'O Modelo de plano deve ter de 1 a 40 Disciplinas.',
    ]);
    expect(errorsOf(model({ subjects: [...subjects, subject()] }))).toEqual([
      'O Modelo de plano deve ter de 1 a 40 Disciplinas.',
    ]);
    expect(errorsOf(model({ subjects: [subject({ name: tooLong })] }))[0]).toContain(
      'O nome da Disciplina deve ter no máximo 200 caracteres.',
    );
    expect(errorsOf(model({ subjects: [subject({ topics: [...topics, 'extra'] })] }))).toEqual([
      'Disciplina 1 (Redes): A Disciplina deve ter no máximo 150 Tópicos.',
    ]);
    expect(errorsOf(model({ subjects: [subject({ topics: ['', tooLong, 7] })] }))).toEqual([
      'Disciplina 1 (Redes), Tópico 1: Informe o nome do Tópico.',
      'Disciplina 1 (Redes), Tópico 2: O nome do Tópico deve ter no máximo 200 caracteres.',
      'Disciplina 1 (Redes), Tópico 3: Informe o nome do Tópico.',
    ]);
  });

  it('recusa tipos incorretos e caracteres que não podem ser gravados', () => {
    expect(errorsOf(model({ name: 10, exam_date: '', subjects: 'x' }))).toHaveLength(3);
    expect(errorsOf(model({ subjects: ['x'] }))).toEqual([
      'Disciplina 1: A Disciplina deve ser um objeto.',
    ]);
    expect(errorsOf(model({ subjects: [subject({ weight: '3', topics: 'OSI' })] }))).toEqual([
      'Disciplina 1 (Redes): O peso deve ser um número inteiro de 1 a 5.',
      'Disciplina 1 (Redes): Os Tópicos devem ser uma lista.',
    ]);
    expect(errorsOf(model({ subjects: [subject({ topics: ['a\u0000b'] })] }))).toEqual([
      'Disciplina 1 (Redes), Tópico 1: O texto contém caracteres inválidos.',
    ]);
  });

  it('avisa sobre data passada e aceita ausência de data', () => {
    expect(parse(model({ exam_date: '2026-12-31' }))).toMatchObject({
      valid: true,
      warnings: ['A data da prova (31/12/2026) já passou. Você ainda pode criar o Plano.'],
    });
    expect(parse(model({ exam_date: TODAY }))).toMatchObject({ valid: true, warnings: [] });
    expect(parse(model({ exam_date: undefined }))).toMatchObject({
      valid: true,
      model: { exam_date: null },
    });
  });

  it('ignora chaves extras e remove espaços nas pontas', () => {
    const result = parse(
      model({ extra: 1, name: ' Concurso X ', subjects: [subject({ cor: 'azul', topics: [' OSI '] })] }),
    );
    expect(result).toEqual({
      valid: true,
      model: model({ subjects: [subject({ topics: ['OSI'] })] }),
      warnings: [],
    });
  });

  it('aceita todos os modelos embutidos (RF14)', () => {
    for (const builtIn of builtInPlanModels) {
      expect(parse(builtIn.model)).toMatchObject({ valid: true, model: builtIn.model });
    }
  });
});

describe('prompt padrão (RF15, RN15)', () => {
  it('preenche os campos e preserva cifrões do conteúdo', () => {
    const prompt = buildPlanModelPrompt({
      exam: 'TRT',
      role: 'Analista',
      examDate: '2027-05-02',
      syllabus: '1 SQL $& e $$',
    });
    expect(prompt.startsWith('Você é um especialista em organização de estudos')).toBe(true);
    expect(prompt).toContain('Concurso: TRT\nCargo: Analista\n');
    expect(prompt).toContain('null se não houver): 2027-05-02\n');
    expect(prompt.endsWith('Conteúdo programático:\n1 SQL $& e $$')).toBe(true);
  });

  it('mantém os marcadores dos campos vazios', () => {
    const prompt = buildPlanModelPrompt({ exam: '', role: ' ', examDate: '', syllabus: '' });
    expect(prompt).toContain('Concurso: [NOME DO CONCURSO]');
    expect(prompt).toContain('Cargo: [CARGO]');
    expect(prompt).toContain('[DATA DA PROVA, se houver]');
    expect(prompt.endsWith('[COLE AQUI O CONTEÚDO PROGRAMÁTICO]')).toBe(true);
    expect(doc.replace(/\r\n/g, '\n')).toContain(`\`\`\`text\n${prompt}\n\`\`\``);
  });
});
