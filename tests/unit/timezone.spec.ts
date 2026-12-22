import { describe, expect, it } from 'vitest';
import {
  detectBrowserTimezone,
  getAvailableTimezones,
  isValidTimezone,
} from '@/modules/auth/services/timezone';

describe('timezone (RNF06)', () => {
  it('valida fusos horários IANA válidos e rejeita inválidos', () => {
    expect(isValidTimezone('America/Sao_Paulo')).toBe(true);
    expect(isValidTimezone('America/Manaus')).toBe(true);
    expect(isValidTimezone('UTC')).toBe(true);
    expect(isValidTimezone('')).toBe(false);
    expect(isValidTimezone('   ')).toBe(false);
    expect(isValidTimezone('Fuso/Inexistente')).toBe(false);
  });

  it('detecta um fuso horário válido do navegador', () => {
    const detected = detectBrowserTimezone();
    expect(isValidTimezone(detected)).toBe(true);
  });

  it('inclui fusos do Brasil e o fuso atual na lista disponível', () => {
    const list = getAvailableTimezones('America/Manaus');
    expect(list).toContain('America/Sao_Paulo');
    expect(list).toContain('America/Manaus');
  });
});
