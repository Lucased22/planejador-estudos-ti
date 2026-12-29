import { describe, expect, it } from 'vitest';
import { assertLocalSupabaseUrl } from '../integration/local-supabase-url';

describe('assertLocalSupabaseUrl (RNF07)', () => {
  it('aceita as URLs locais explícitas do Supabase', () => {
    expect(() => assertLocalSupabaseUrl('http://127.0.0.1:54321')).not.toThrow();
    expect(() => assertLocalSupabaseUrl('http://localhost:54321')).not.toThrow();
    expect(() => assertLocalSupabaseUrl('http://127.0.0.1:54321/')).not.toThrow();
  });

  it('recusa URL hospedada ou de outro destino', () => {
    expect(() => assertLocalSupabaseUrl('https://xyzcompany.supabase.co')).toThrow(
      /recusam o destino/,
    );
    expect(() => assertLocalSupabaseUrl('http://127.0.0.1:54322')).toThrow(/recusam o destino/);
    expect(() => assertLocalSupabaseUrl('https://127.0.0.1:54321')).toThrow(/recusam o destino/);
  });

  it('recusa URL vazia ou inválida', () => {
    expect(() => assertLocalSupabaseUrl('')).toThrow(/ausente/);
    expect(() => assertLocalSupabaseUrl('   ')).toThrow(/ausente/);
    expect(() => assertLocalSupabaseUrl('nao-e-url')).toThrow(/inválida/);
  });
});
