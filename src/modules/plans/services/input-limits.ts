export const MAX_VISIBLE_ERRORS = 20;

export function exceedsBytes(text: string, limit: number): boolean {
  // Cada unidade UTF-16 ocupa de 1 a 3 bytes em UTF-8.
  if (text.length > limit) return true;
  return text.length * 3 > limit && new TextEncoder().encode(text).length > limit;
}

export function limitErrors(errors: string[], total = errors.length): string[] {
  const hidden = total - MAX_VISIBLE_ERRORS;
  if (hidden <= 0) return errors;
  return [
    ...errors.slice(0, MAX_VISIBLE_ERRORS),
    hidden === 1 ? 'E mais 1 erro.' : `E mais ${hidden} erros.`,
  ];
}
