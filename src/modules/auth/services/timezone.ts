const FALLBACK_TIMEZONE = 'America/Sao_Paulo';

const BRAZIL_AND_COMMON_TIMEZONES = [
  'America/Sao_Paulo',
  'America/Manaus',
  'America/Cuiaba',
  'America/Campo_Grande',
  'America/Belem',
  'America/Fortaleza',
  'America/Recife',
  'America/Bahia',
  'America/Rio_Branco',
  'America/Porto_Velho',
  'America/Boa_Vista',
  'America/Noronha',
  'UTC',
  'Europe/Lisbon',
  'Europe/London',
  'America/New_York',
] as const;

export function isValidTimezone(timezone: string): boolean {
  const trimmed = timezone.trim();
  if (!trimmed) {
    return false;
  }

  try {
    Intl.DateTimeFormat('pt-BR', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function detectBrowserTimezone(): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected && isValidTimezone(detected)) {
      return detected;
    }
  } catch {
    // Fallback para o fuso padrão do Brasil quando o ambiente não expõe o fuso.
  }

  return FALLBACK_TIMEZONE;
}

export function getAvailableTimezones(currentTimezone?: string): string[] {
  const unique = new Set<string>(BRAZIL_AND_COMMON_TIMEZONES);

  if (typeof Intl.supportedValuesOf === 'function') {
    try {
      for (const tz of Intl.supportedValuesOf('timeZone')) {
        unique.add(tz);
      }
    } catch {
      // Mantém a lista padrão caso supportedValuesOf falhe.
    }
  }

  if (currentTimezone && isValidTimezone(currentTimezone)) {
    unique.add(currentTimezone);
  }

  return Array.from(unique);
}
