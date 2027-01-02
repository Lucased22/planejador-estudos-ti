-- Exclusão da própria conta (RF01, RN07, RN31, RNF07)
create function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_claims jsonb := auth.jwt();
  v_login numeric;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  -- "amr" guarda o horário do login com senha; renovar o token não o altera.
  select max((a.value ->> 'timestamp')::numeric) into v_login
  from jsonb_array_elements(coalesce(v_claims -> 'amr', '[]'::jsonb)) a
  where a.value ->> 'method' = 'password';

  if v_login is null
    or v_login < extract(epoch from now()) - 300
    or not exists (
      select 1 from auth.sessions s
      where s.id = (v_claims ->> 'session_id')::uuid and s.user_id = v_user
    )
  then
    raise exception 'Confirme sua senha novamente para excluir a conta.' using errcode = 'PT403';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('study_plans:' || v_user::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('timer:' || v_user::text, 0));
  -- Perfil, Planos e tudo o que pertence a eles caem em cascata.
  delete from auth.users u where u.id = v_user;
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
