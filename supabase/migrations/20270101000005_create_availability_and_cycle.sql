-- Disponibilidade semanal e Blocos do Ciclo (RF04, RF05, RN02, RN04, RNF07)
-- Uma linha por Plano: os sete dias e as durações mudam juntos, sob a mesma versão.
create table public.weekly_availability (
  plan_id uuid primary key,
  user_id uuid not null default auth.uid(),
  -- Posição 1 é segunda-feira e 7 é domingo.
  minutes integer[] not null check (
    array_ndims(minutes) = 1
    and array_lower(minutes, 1) = 1
    and cardinality(minutes) = 7
    and array_position(minutes, null) is null
    and 0 <= all (minutes)
    and 1440 >= all (minutes)
  ),
  block_minutes smallint not null check (block_minutes between 15 and 240),
  review_minutes smallint not null check (review_minutes between 10 and 120),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (plan_id, user_id) references public.study_plans (id, user_id) on delete cascade
);

create index weekly_availability_user_id_idx on public.weekly_availability (user_id);
create trigger weekly_availability_before_update before update on public.weekly_availability
  for each row execute function public.bump_row_version();

alter table public.subjects add constraint subjects_id_plan_id_key unique (id, plan_id);

create table public.cycle_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  plan_id uuid not null,
  subject_id uuid not null,
  round_number integer not null check (round_number >= 1),
  position integer not null check (position >= 1),
  duration_minutes smallint not null check (duration_minutes between 1 and 240),
  status text not null default 'pending' check (status in ('pending', 'completed')),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, round_number, position),
  foreign key (plan_id, user_id) references public.study_plans (id, user_id) on delete cascade,
  foreign key (subject_id, plan_id) references public.subjects (id, plan_id) on delete cascade
);

create index cycle_items_user_id_idx on public.cycle_items (user_id);
create index cycle_items_subject_id_idx on public.cycle_items (subject_id);
create trigger cycle_items_before_update before update on public.cycle_items
  for each row execute function public.bump_row_version();

alter table public.weekly_availability enable row level security;
alter table public.cycle_items enable row level security;

create policy "Usuários leem apenas a própria disponibilidade"
  on public.weekly_availability for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Usuários criam disponibilidade nos próprios planos"
  on public.weekly_availability for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.study_plans p where p.id = plan_id and p.archived_at is null)
  );
create policy "Usuários atualizam disponibilidade dos próprios planos"
  on public.weekly_availability for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.study_plans p where p.id = plan_id and p.archived_at is null)
  )
  with check ((select auth.uid()) = user_id);

create policy "Usuários leem apenas os próprios blocos"
  on public.cycle_items for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.weekly_availability, public.cycle_items from anon, authenticated;
grant select on table public.weekly_availability, public.cycle_items to authenticated;
grant insert (plan_id, minutes, block_minutes, review_minutes)
  on table public.weekly_availability to authenticated;
grant update (minutes, block_minutes, review_minutes)
  on table public.weekly_availability to authenticated;
grant select, insert, update, delete
  on table public.weekly_availability, public.cycle_items to service_role;

-- Grava de uma vez a Volta calculada no navegador. Repetir a mesma Volta não tem efeito.
create function public.create_cycle_round(
  p_plan_id uuid,
  p_round_number integer,
  p_availability_version integer,
  p_blocks jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_last integer;
  v_version integer;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('cycle:' || p_plan_id::text, 0));

  if not exists (
    select 1 from public.study_plans
    where id = p_plan_id and user_id = v_user and archived_at is null
  ) then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;

  select coalesce(max(round_number), 0) into v_last
  from public.cycle_items where plan_id = p_plan_id;

  if p_round_number between 1 and v_last then
    return;
  end if;

  select version into v_version
  from public.weekly_availability where plan_id = p_plan_id for share;

  if p_round_number is distinct from v_last + 1
    or v_version is null
    or v_version is distinct from p_availability_version
    or exists (select 1 from public.cycle_items where plan_id = p_plan_id and status = 'pending')
  then
    raise exception 'O Ciclo ou a disponibilidade mudou.' using errcode = 'PT409';
  end if;

  if jsonb_typeof(p_blocks) is distinct from 'array' then
    raise exception 'Lista de blocos inválida.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_blocks) = 0 then
    raise exception 'A volta precisa de ao menos um bloco.' using errcode = '22023';
  end if;

  insert into public.cycle_items (user_id, plan_id, subject_id, round_number, position, duration_minutes)
  select
    v_user,
    p_plan_id,
    (value ->> 'subject_id')::uuid,
    p_round_number,
    ordinality,
    (value ->> 'duration_minutes')::smallint
  from jsonb_array_elements(p_blocks) with ordinality;
end;
$$;

revoke all on function public.create_cycle_round(uuid, integer, integer, jsonb) from public, anon;
grant execute on function public.create_cycle_round(uuid, integer, integer, jsonb) to authenticated;
