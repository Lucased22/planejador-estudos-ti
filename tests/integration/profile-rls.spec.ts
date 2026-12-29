// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createSupabaseAuthRepository } from '@/infrastructure/supabase/auth-repository';
import { createSupabaseProfileRepository } from '@/infrastructure/supabase/profile-repository';
import { createAuthService, VersionConflictError } from '@/modules/auth/services/auth-service';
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

describe.skipIf(!SUPABASE_ANON_KEY)('RLS de user_profiles contra Supabase local (RNF07)', () => {
  it('um usuário não lê nem altera o perfil de outro usuário', async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const clientA = createIsolatedClient();
    const serviceA = createAuthService(
      createSupabaseAuthRepository(clientA),
      createSupabaseProfileRepository(clientA),
      () => 'America/Sao_Paulo',
    );

    const clientB = createIsolatedClient();
    const profileRepoB = createSupabaseProfileRepository(clientB);
    const serviceB = createAuthService(
      createSupabaseAuthRepository(clientB),
      profileRepoB,
      () => 'America/Manaus',
    );

    const resultA = await serviceA.signUp({
      email: `usuario-a-${suffix}@exemplo.com`,
      password: 'senha-segura-123',
    });
    if (resultA.status !== 'authenticated') {
      throw new Error('O Supabase local deveria autenticar o cadastro sem confirmação de e-mail.');
    }

    expect(resultA.profile.timezone).toBe('America/Sao_Paulo');

    const updatedA = await serviceA.updateTimezone(
      resultA.user.id,
      'America/Recife',
      resultA.profile.version,
    );
    expect(updatedA.timezone).toBe('America/Recife');

    await serviceB.signUp({
      email: `usuario-b-${suffix}@exemplo.com`,
      password: 'senha-segura-123',
    });

    expect(await profileRepoB.getByUserId(resultA.user.id)).toBeNull();

    await expect(
      profileRepoB.updateTimezone(resultA.user.id, 'UTC', updatedA.version),
    ).rejects.toBeInstanceOf(VersionConflictError);

    const profileAAfterAttack = await createSupabaseProfileRepository(clientA).getByUserId(
      resultA.user.id,
    );
    expect(profileAAfterAttack?.timezone).toBe('America/Recife');
    expect(profileAAfterAttack?.version).toBe(updatedA.version);
  });
});
