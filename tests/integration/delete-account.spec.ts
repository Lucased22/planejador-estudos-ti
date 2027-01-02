// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createSupabaseAccountRepository } from '@/infrastructure/supabase/auth-repository';
import { createAccountService, DELETE_CONFIRMATION } from '@/modules/auth/services/account-service';
import { PASSWORD, SUPABASE_ANON_KEY, TABLES, seedUser, snapshot, sql } from './security-fixture';

const count = (id: string) => sql(`select count(*) from auth.users where id = '${id}'`);

describe.skipIf(!SUPABASE_ANON_KEY)('Exclusão da própria conta (RN31, RNF07)', { timeout: 30_000 }, () => {
  it('exige senha correta e apaga só a conta de quem chama', async () => {
    const user = await seedUser();
    const other = await seedUser();
    const before = snapshot(other.id);
    const service = createAccountService(createSupabaseAccountRepository(user.client));

    await expect(service.deleteAccount({ email: user.email, password: 'senha-errada-1' }, DELETE_CONFIRMATION)).rejects.toThrow('Senha incorreta');
    expect(count(user.id)).toBe('1');

    await service.deleteAccount({ email: user.email, password: PASSWORD }, DELETE_CONFIRMATION);
    expect(count(user.id)).toBe('0');
    expect(snapshot(user.id).split('\n')).toEqual(TABLES.map(() => '[]'));
    expect(snapshot(other.id)).toBe(before);
    sql(`delete from auth.users where id = '${other.id}'`);
  });

  it('recusa login antigo ou sessão encerrada', async () => {
    const user = await seedUser({ timer: false });
    const session = sql(`select id from auth.sessions where user_id = '${user.id}'`);
    const attempt = (age: number, method = 'password') => {
      const claims = JSON.stringify({ sub: user.id, session_id: session, amr: [{ method, timestamp: Math.floor(Date.now() / 1000) - age }] });
      return sql(`do $$ begin
        perform set_config('request.jwt.claims', '${claims}', true);
        begin perform public.delete_own_account(); exception when sqlstate 'PT403' then return; end;
        raise exception 'aceitou';
      end $$;`);
    };
    attempt(600, 'password');
    attempt(0, 'recovery');
    await user.client.auth.signOut({ scope: 'local' });
    attempt(0);
    expect(count(user.id)).toBe('1');
    sql(`delete from auth.users where id = '${user.id}'`);
  });
});
