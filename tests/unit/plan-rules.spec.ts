import { describe, expect, it } from 'vitest';
import {
  formatExamDate,
  isExamDatePast,
  todayInTimezone,
  validatePlanInput,
} from '@/modules/plans/services/plan-rules';

describe('validação do Plano (RF02, RN17)', () => {
  it('remove espaços das pontas e aceita Plano sem data da prova', () => {
    expect(validatePlanInput({ name: '  ANPD 2026  ', examDate: '' })).toEqual({
      valid: true,
      value: { name: 'ANPD 2026', examDate: null },
    });
  });

  it('recusa nome vazio', () => {
    expect(validatePlanInput({ name: '   ', examDate: null })).toEqual({
      valid: false,
      errors: { name: 'Informe o nome do Plano.' },
    });
  });

  it('aceita 200 caracteres e recusa 201', () => {
    expect(validatePlanInput({ name: 'a'.repeat(200), examDate: null }).valid).toBe(true);
    expect(validatePlanInput({ name: 'a'.repeat(201), examDate: null })).toEqual({
      valid: false,
      errors: { name: 'O nome do Plano deve ter no máximo 200 caracteres.' },
    });
  });

  it('recusa data inexistente', () => {
    expect(validatePlanInput({ name: 'ANPD', examDate: '2027-02-30' })).toEqual({
      valid: false,
      errors: { examDate: 'Informe uma data da prova válida.' },
    });
  });
});

describe('data da prova (RN17, RNF06)', () => {
  it('considera o dia atual no fuso do usuário', () => {
    const now = new Date('2027-01-02T02:00:00Z');
    expect(todayInTimezone('America/Manaus', now)).toBe('2027-01-01');
    expect(todayInTimezone('UTC', now)).toBe('2027-01-02');
  });

  it('trata como passada apenas a data anterior a hoje', () => {
    expect(isExamDatePast('2026-12-31', '2027-01-01')).toBe(true);
    expect(isExamDatePast('2027-01-01', '2027-01-01')).toBe(false);
    expect(isExamDatePast(null, '2027-01-01')).toBe(false);
  });

  it('formata em pt-BR sem deslocar o dia', () => {
    expect(formatExamDate('2027-04-18')).toBe('18/04/2027');
  });
});
