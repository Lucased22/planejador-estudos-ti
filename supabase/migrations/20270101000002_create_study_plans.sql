-- Planos e Plano ativo único por usuário (RF02, RN01, RN17, RNF07)
create table public.study_plans (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 200),
  exam_date date,
  is_active boolean not null default false,
  archived_at timestamptz,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now(),
  constraint study_plans_archived_not_active check (not (is_active and archived_at is not null))
);

create index study_plans_user_id_idx on public.study_plans (user_id, created_at);
create unique index study_plans_one_active_per_user on public.study_plans (user_id) where is_active;

create function public.handle_study_plans_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.archived_at is not null then
    new.is_active := false;
  end if;
  new.updated_at := now();
  -- A versão protege o conteúdo editável; trocar o Plano ativo não gera conflito de edição.
  if (new.name, new.exam_date, new.archived_at) is distinct from (old.name, old.exam_date, old.archived_at) then
    new.version := old.version + 1;
  else
    new.version := old.version;
  end if;
  return new;
end;
$$;

create trigger study_plans_before_update
  before update on public.study_plans
  for each row
  execute function public.handle_study_plans_update();

alter table public.study_plans enable row level security;

create policy "Usuários leem apenas os próprios planos"
  on public.study_plans for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Usuários atualizam apenas os próprios planos"
  on public.study_plans for update to authenticated
  using ((select auth.uid()) = user_id and archived_at is null)
  with check ((select auth.uid()) = user_id);

-- Criação e ativação passam só pelas funções abaixo, que serializam as escritas por usuário.
revoke all on table public.study_plans from anon, authenticated;
grant select on table public.study_plans to authenticated;
grant update (name, exam_date, archived_at) on table public.study_plans to authenticated;
grant select, insert, update, delete on table public.study_plans to service_role;

create function public.create_study_plan(p_id uuid, p_name text, p_exam_date date default null)
returns public.study_plans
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

  select * into v_plan from public.study_plans where id = p_id and user_id = v_user;
  if found then
    return v_plan;
  end if;

  insert into public.study_plans (id, user_id, name, exam_date, is_active)
  values (
    p_id,
    v_user,
    btrim(p_name),
    p_exam_date,
    not exists (select 1 from public.study_plans where user_id = v_user and is_active)
  )
  returning * into v_plan;

  return v_plan;
end;
$$;

create function public.activate_study_plan(p_id uuid)
returns public.study_plans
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

  select * into v_plan from public.study_plans
  where id = p_id and user_id = v_user and archived_at is null
  for update;
  if not found then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;

  if v_plan.is_active then
    return v_plan;
  end if;

  update public.study_plans set is_active = false where user_id = v_user and is_active;
  update public.study_plans set is_active = true where id = p_id and user_id = v_user
  returning * into v_plan;

  return v_plan;
end;
$$;

revoke all on function public.create_study_plan(uuid, text, date) from public, anon;
revoke all on function public.activate_study_plan(uuid) from public, anon;
grant execute on function public.create_study_plan(uuid, text, date) to authenticated;
grant execute on function public.activate_study_plan(uuid) to authenticated;
