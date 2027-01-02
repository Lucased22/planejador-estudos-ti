-- Arquivamento e exclusão definitiva de Planos (RF02, RN07, RN17, RN27, RNF07)
revoke update (archived_at) on table public.study_plans from authenticated;

create function public.archive_study_plan(p_id uuid, p_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_plan public.study_plans;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('study_plans:' || v_user::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('timer:' || v_user::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cycle:' || p_id::text, 0));

  select * into v_plan from public.study_plans p
  where p.id = p_id and p.user_id = v_user
  for update;
  if not found then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;
  if v_plan.archived_at is not null then
    return;
  end if;
  if v_plan.version is distinct from p_version then
    raise exception 'O Plano mudou.' using errcode = 'PT409';
  end if;
  -- Um Plano arquivado não aceita Sessões, então o tempo medido se perderia.
  if exists (select 1 from public.timer_state t where t.user_id = v_user and t.plan_id = p_id) then
    raise exception 'Há um Cronômetro neste Plano.' using errcode = 'PT423';
  end if;

  update public.study_plans p set archived_at = now(), is_active = false where p.id = p_id;
end;
$$;

create function public.delete_study_plan(p_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_plan public.study_plans;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('study_plans:' || v_user::text, 0));

  select * into v_plan from public.study_plans p
  where p.id = p_id and p.user_id = v_user
  for update;
  -- Repetição de uma exclusão cuja resposta se perdeu.
  if not found then
    return;
  end if;
  if v_plan.archived_at is null then
    raise exception 'Só Planos arquivados podem ser excluídos.' using errcode = 'P0002';
  end if;
  if v_plan.name is distinct from p_name then
    raise exception 'O nome não confere.' using errcode = '22023';
  end if;

  delete from public.study_plans p where p.id = p_id;
end;
$$;

revoke all on function public.archive_study_plan(uuid, integer) from public, anon;
revoke all on function public.delete_study_plan(uuid, text) from public, anon;
grant execute on function public.archive_study_plan(uuid, integer) to authenticated;
grant execute on function public.delete_study_plan(uuid, text) to authenticated;
