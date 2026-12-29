import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseAuthRepository } from '@/infrastructure/supabase/auth-repository';

describe('auth repository logout (RF01)', () => {
  it('encerra somente a sessão local do dispositivo', async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const client = {
      auth: { signOut },
    } as unknown as SupabaseClient;

    await createSupabaseAuthRepository(client).signOut();

    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
