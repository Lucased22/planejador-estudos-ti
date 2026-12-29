// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabaseAuthRepository } from '@/infrastructure/supabase/auth-repository';
import { createSupabaseProfileRepository } from '@/infrastructure/supabase/profile-repository';
import { createAuthService } from '@/modules/auth/services/auth-service';
import { assertLocalSupabaseUrl } from './local-supabase-url';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';

if (SUPABASE_ANON_KEY) {
  assertLocalSupabaseUrl(SUPABASE_URL);
}

function createIsolatedClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

describe.skipIf(!SUPABASE_ANON_KEY)('validação de fuso no banco (RNF06, RNF07)', () => {
  it('aceita fusos IANA e recusa valores inválidos sem abrir o perfil de outro usuário', async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const clientA = createIsolatedClient();
    const serviceA = createAuthService(
      createSupabaseAuthRepository(clientA),
      createSupabaseProfileRepository(clientA),
      () => 'America/Sao_Paulo',
    );

    const signUpA = await serviceA.signUp({
      email: `fuso-a-${suffix}@exemplo.com`,
      password: 'senha-segura-123',
    });
    if (signUpA.status !== 'authenticated') {
      throw new Error('O Supabase local deveria autenticar o cadastro sem confirmação de e-mail.');
    }

    const updatedSaoPaulo = await serviceA.updateTimezone(
      signUpA.user.id,
      'America/Sao_Paulo',
      signUpA.profile.version,
    );
    expect(updatedSaoPaulo.timezone).toBe('America/Sao_Paulo');

    const updatedUtc = await serviceA.updateTimezone(
      signUpA.user.id,
      'UTC',
      updatedSaoPaulo.version,
    );
    expect(updatedUtc.timezone).toBe('UTC');

    const invalidUpdate = await clientA
      .from('user_profiles')
      .update({ timezone: 'Fuso/Invalido' })
      .eq('user_id', signUpA.user.id)
      .select('timezone')
      .maybeSingle();
    expect(invalidUpdate.error).not.toBeNull();

    const emptyUpdate = await clientA
      .from('user_profiles')
      .update({ timezone: '' })
      .eq('user_id', signUpA.user.id)
      .select('timezone')
      .maybeSingle();
    expect(emptyUpdate.error).not.toBeNull();

    const profileAfterInvalid = await createSupabaseProfileRepository(clientA).getByUserId(
      signUpA.user.id,
    );
    expect(profileAfterInvalid?.timezone).toBe('UTC');
    expect(profileAfterInvalid?.version).toBe(updatedUtc.version);

    const clientB = createIsolatedClient();
    const serviceB = createAuthService(
      createSupabaseAuthRepository(clientB),
      createSupabaseProfileRepository(clientB),
      () => 'America/Manaus',
    );
    await serviceB.signUp({
      email: `fuso-b-${suffix}@exemplo.com`,
      password: 'senha-segura-123',
    });

    expect(await createSupabaseProfileRepository(clientB).getByUserId(signUpA.user.id)).toBeNull();
  });
});
