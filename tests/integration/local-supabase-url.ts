const ALLOWED_LOCAL_SUPABASE_URLS = new Set([
  'http://127.0.0.1:54321',
  'http://localhost:54321',
]);

export function assertLocalSupabaseUrl(url: string): void {
  const normalized = url.trim().replace(/\/+$/, '');

  if (!normalized) {
    throw new Error(
      'URL do Supabase ausente. Os testes de integração só podem usar http://127.0.0.1:54321 ou http://localhost:54321.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(
      `URL do Supabase inválida: "${url}". Os testes de integração só podem usar http://127.0.0.1:54321 ou http://localhost:54321.`,
    );
  }

  const origin = parsed.origin;
  if (!ALLOWED_LOCAL_SUPABASE_URLS.has(origin) || parsed.pathname !== '/') {
    throw new Error(
      `Os testes de integração recusam o destino "${url}". Use apenas o Supabase local em http://127.0.0.1:54321 ou http://localhost:54321.`,
    );
  }
}
