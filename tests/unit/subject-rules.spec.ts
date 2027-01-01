import { describe, expect, it } from 'vitest';
import {
  DIFFICULTY_OPTIONS,
  WEIGHT_OPTIONS,
  availableTopicActions,
  describeTopicProgress,
  validateSubjectInput,
  validateTopicName,
} from '@/modules/subjects/services/subject-rules';

const valid = { name: 'Redes', weight: 3, difficulty: 2 };

describe('validação de Disciplina (RF03)', () => {
  it('aceita valores válidos e remove espaços das pontas', () => {
    expect(validateSubjectInput({ ...valid, name: ' Redes ' })).toEqual({
      valid: true,
      value: valid,
    });
  });

  it.each([0, 6, 2.5, Number.NaN])('recusa peso %s', (weight) => {
    expect(validateSubjectInput({ ...valid, weight })).toEqual({
      valid: false,
      errors: { weight: 'O peso deve ser um número inteiro de 1 a 5.' },
    });
  });

  it.each([0, 4, 1.5])('recusa dificuldade %s', (difficulty) => {
    expect(validateSubjectInput({ ...valid, difficulty })).toEqual({
      valid: false,
      errors: { difficulty: 'A dificuldade deve ser um número inteiro de 1 a 3.' },
    });
  });

  it('recusa nome vazio ou acima de 200 caracteres', () => {
    expect(validateSubjectInput({ ...valid, name: ' ' }).valid).toBe(false);
    expect(validateSubjectInput({ ...valid, name: 'a'.repeat(200) }).valid).toBe(true);
    expect(validateSubjectInput({ ...valid, name: 'a'.repeat(201) }).valid).toBe(false);
  });

  it('explica os valores de peso e dificuldade', () => {
    expect(WEIGHT_OPTIONS.map((o) => o.label)).toEqual([
      '1 – pouco cobrado',
      '2',
      '3 – cobrança média',
      '4',
      '5 – muito cobrado',
    ]);
    expect(DIFFICULTY_OPTIONS.map((o) => o.label)).toEqual([
      '1 – tenho boa base',
      '2 – base parcial',
      '3 – pouca ou nenhuma base',
    ]);
  });
});

describe('Tópicos (RF03)', () => {
  it('valida o nome do Tópico', () => {
    expect(validateTopicName(' DNS ')).toEqual({ valid: true, value: 'DNS' });
    expect(validateTopicName('')).toEqual({ valid: false, error: 'Informe o nome do Tópico.' });
    expect(validateTopicName('a'.repeat(201)).valid).toBe(false);
  });

  it('Tópicos dispensados ficam fora do progresso', () => {
    expect(describeTopicProgress([])).toBe('Sem Tópicos');
    expect(describeTopicProgress([{ status: 'dismissed' }])).toBe('Todos os Tópicos dispensados');
    expect(
      describeTopicProgress([
        { status: 'completed' },
        { status: 'pending' },
        { status: 'dismissed' },
      ]),
    ).toBe('1 de 2 Tópicos concluídos');
  });

  it('Tópico pendente pode ser concluído ou dispensado', () => {
    expect(availableTopicActions('pending').map((a) => a.target)).toEqual([
      'completed',
      'dismissed',
    ]);
  });

  it.each(['completed', 'dismissed'] as const)('Tópico %s pode ser reaberto', (status) => {
    expect(availableTopicActions(status)).toEqual([{ label: 'Reabrir', target: 'pending' }]);
  });
});
