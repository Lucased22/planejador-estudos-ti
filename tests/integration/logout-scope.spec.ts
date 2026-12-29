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

describe.skipIf(!SUPABASE_ANON_KEY)('logout local por dispositivo (RF01)', () => {
  it('sair em um dispositivo preserva a sessão e o perfil no outro', async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const email = `logout-local-${suffix}@exemplo.com`;
    const password = 'senha-segura-123';

    const clientA = createIsolatedClient();
    const clientB = createIsolatedClient();
    const serviceA = createAuthService(
      createSupabaseAuthRepository(clientA),
      createSupabaseProfileRepository(clientA),
      () => 'America/Sao_Paulo',
    );
    const serviceB = createAuthService(
      createSupabaseAuthRepository(clientB),
      createSupabaseProfileRepository(clientB),
      () => 'America/Manaus',
    );

    const signUpResult = await serviceA.signUp({ email, password });
    if (signUpResult.status !== 'authenticated') {
      throw new Error('O Supabase local deveria autenticar o cadastro sem confirmação de e-mail.');
    }

    const signInB = await serviceB.signIn({ email, password });
    expect(signInB.user.id).toBe(signUpResult.user.id);

    await serviceA.signOut();

    const sessionA = await clientA.auth.getSession();
    const sessionB = await clientB.auth.getSession();
    expect(sessionA.data.session).toBeNull();
    expect(sessionB.data.session?.user.id).toBe(signUpResult.user.id);

    const profileB = await createSupabaseProfileRepository(clientB).getByUserId(signUpResult.user.id);
    expect(profileB?.userId).toBe(signUpResult.user.id);
    expect(profileB?.timezone).toBe('America/Sao_Paulo');
  });
});
