import { describe, expect, it } from 'vitest';
import {
  elapsedSeconds,
  formatElapsed,
  isEarlyFinish,
  needsTimeConfirmation,
  studiedMinutes,
} from '@/modules/study-sessions/services/timer-rules';

const START = Date.parse('2027-01-10T12:00:00Z');

describe('Cronômetro (RF07, RN06, RN13, RN23)', () => {
  it('soma o trecho em andamento ao tempo acumulado', () => {
    expect(elapsedSeconds({ startedAt: START, accumulatedSeconds: 120 }, START + 90_500)).toBe(210);
  });

  it('pausado, mantém só o tempo acumulado', () => {
    expect(elapsedSeconds({ startedAt: null, accumulatedSeconds: 120 }, START + 90_000)).toBe(120);
  });

  it('ignora diferença negativa entre relógios', () => {
    expect(elapsedSeconds({ startedAt: START, accumulatedSeconds: 60 }, START - 5_000)).toBe(60);
  });

  it('conta minutos completos, com mínimo de 1', () => {
    expect(studiedMinutes(0)).toBe(1);
    expect(studiedMinutes(20)).toBe(1);
    expect(studiedMinutes(25 * 60 + 59)).toBe(25);
    expect(studiedMinutes(40 * 60)).toBe(40);
  });

  it('identifica encerramento antes da duração do Bloco', () => {
    expect(isEarlyFinish(40 * 60 - 1, 40)).toBe(true);
    expect(isEarlyFinish(40 * 60, 40)).toBe(false);
    expect(isEarlyFinish(5, 1)).toBe(true);
  });

  it('pede confirmação acima do dobro do Bloco ou de 4 horas', () => {
    expect(needsTimeConfirmation(80 * 60, 40)).toBe(false);
    expect(needsTimeConfirmation(80 * 60 + 1, 40)).toBe(true);
    expect(needsTimeConfirmation(240 * 60, 180)).toBe(false);
    expect(needsTimeConfirmation(240 * 60 + 1, 180)).toBe(true);
  });

  it('formata o tempo decorrido', () => {
    expect(formatElapsed(65)).toBe('00:01:05');
    expect(formatElapsed(3600 * 26)).toBe('26:00:00');
  });
});
