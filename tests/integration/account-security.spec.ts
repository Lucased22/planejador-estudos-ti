// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createSupabaseAccountRepository,
  createSupabaseAuthRepository,
} from '@/infrastructure/supabase/auth-repository';
import { PASSWORD, SUPABASE_ANON_KEY, newClient, newUser, sql } from './security-fixture';

async function recoveryLink(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const found = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=to:${email}`)).json();
    const id = found.messages?.[0]?.ID;
    if (id) {
      const message = await (await fetch(`http://127.0.0.1:54324/api/v1/message/${id}`)).json();
      return /href="([^"]+)"/.exec(message.HTML)![1].replace(/&amp;/g, '&');
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('E-mail de recuperação não chegou.');
}

describe.skipIf(!SUPABASE_ANON_KEY)('Segurança da conta (RF01)', { timeout: 20_000 }, () => {
  afterEach(() => vi.unstubAllGlobals());

  it('recupera a senha pelo link enviado por e-mail', async () => {
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    const user = await newUser();
    const client = newClient();
    const account = createSupabaseAccountRepository(client);
    await account.requestPasswordReset(user.email);
    const response = await fetch(await recoveryLink(user.email), { redirect: 'manual' });
    const target = new URL(response.headers.get('location')!);
    expect(target.pathname).toBe('/nova-senha');
    const hash = new URLSearchParams(target.hash.slice(1));
    await client.auth.setSession({ access_token: hash.get('access_token')!, refresh_token: hash.get('refresh_token')! });
    await account.updatePassword('outra-senha-456');
    await expect(createSupabaseAuthRepository(newClient()).signIn({ email: user.email, password: PASSWORD })).rejects.toThrow('inválidos');
    await expect(createSupabaseAuthRepository(newClient()).signIn({ email: user.email, password: 'outra-senha-456' })).resolves.toMatchObject({ id: user.id });
    sql(`delete from auth.users where id = '${user.id}'`);
  });

  it('encerra as sessões de todos os dispositivos', async () => {
    const user = await newUser();
    const other = newClient();
    await createSupabaseAuthRepository(other).signIn({ email: user.email, password: PASSWORD });
    await createSupabaseAuthRepository(user.client).signOut('global');
    expect((await other.auth.refreshSession()).error).not.toBeNull();
    sql(`delete from auth.users where id = '${user.id}'`);
  });
});
