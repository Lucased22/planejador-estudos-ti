-- Cronômetro único por usuário (RF07, RN06, RN09, RN23, RNF07)
create table public.timer_state (
  user_id uuid primary key,
  id uuid not null unique,
  plan_id uuid not null,
  subject_id uuid not null,
  cycle_item_id uuid,
  block_minutes smallint not null check (block_minutes > 0),
  started_at timestamptz,
  accumulated_seconds double precision not null default 0 check (accumulated_seconds >= 0),
  is_paused boolean generated always as (started_at is null) stored,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (plan_id, user_id) references public.study_plans (id, user_id) on delete cascade,
  foreign key (subject_id, plan_id) references public.subjects (id, plan_id) on delete cascade,
  foreign key (cycle_item_id, plan_id) references public.cycle_items (id, plan_id)
    on delete set null (cycle_item_id)
);

create index timer_state_plan_id_idx on public.timer_state (plan_id);
create index timer_state_subject_id_idx on public.timer_state (subject_id);
create index timer_state_cycle_item_id_idx on public.timer_state (cycle_item_id);
create trigger timer_state_before_update before update on public.timer_state
  for each row execute function public.bump_row_version();

alter table public.timer_state enable row level security;
create policy "Usuários leem apenas o próprio cronômetro"
  on public.timer_state for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.timer_state from anon, authenticated;
grant select on table public.timer_state to authenticated;
grant select, insert, update, delete on table public.timer_state to service_role;

-- Devolve o horário do servidor para compensar o relógio do dispositivo.
create function public.get_study_timer()
returns table (
  id uuid, plan_id uuid, subject_id uuid, cycle_item_id uuid, block_minutes smallint,
  started_at timestamptz, accumulated_seconds double precision, created_at timestamptz,
  version integer, server_now timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.id, t.plan_id, t.subject_id, t.cycle_item_id, t.block_minutes,
    t.started_at, t.accumulated_seconds, t.created_at, t.version, now()
  from public.timer_state t
  where t.user_id = (select auth.uid());
$$;

create function public.start_study_timer(p_id uuid, p_plan_id uuid, p_cycle_item_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_block public.cycle_items;
  v_existing uuid;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('timer:' || v_user::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cycle:' || p_plan_id::text, 0));

  select t.id into v_existing from public.timer_state t where t.user_id = v_user;
  if found then
    if v_existing = p_id then
      return;
    end if;
    raise exception 'Já existe um Cronômetro ativo.' using errcode = 'PT423';
  end if;

  if exists (select 1 from public.study_sessions s where s.id = p_id and s.user_id = v_user) then
    return;
  end if;

  if not exists (
    select 1 from public.study_plans p
    where p.id = p_plan_id and p.user_id = v_user and p.archived_at is null
  ) then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;

  select * into v_block from public.cycle_items c
  where c.plan_id = p_plan_id and c.status = 'pending'
  order by c.round_number, c.position
  limit 1;

  if not found or v_block.id is distinct from p_cycle_item_id then
    raise exception 'O Ciclo mudou.' using errcode = 'PT409';
  end if;

  insert into public.timer_state (user_id, id, plan_id, subject_id, cycle_item_id, block_minutes, started_at)
  values (v_user, p_id, p_plan_id, v_block.subject_id, v_block.id, v_block.duration_minutes, now());
end;
$$;

create function public.set_study_timer_paused(p_id uuid, p_version integer, p_paused boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_timer public.timer_state;
begin
  perform pg_advisory_xact_lock(hashtextextended('timer:' || v_user::text, 0));
  select * into v_timer from public.timer_state t where t.user_id = v_user and t.id = p_id for update;
  if not found then
    raise exception 'Cronômetro não encontrado.' using errcode = 'PT410';
  end if;
  if v_timer.is_paused = p_paused then
    return;
  end if;
  if v_timer.version is distinct from p_version then
    raise exception 'O Cronômetro mudou.' using errcode = 'PT412';
  end if;

  if p_paused then
    update public.timer_state t set
      accumulated_seconds = t.accumulated_seconds
        + greatest(0, extract(epoch from (now() - t.started_at))),
      started_at = null
    where t.user_id = v_user;
  else
    update public.timer_state t set started_at = now() where t.user_id = v_user;
  end if;
end;
$$;

-- Grava a Sessão, atualiza o Bloco e limpa o Cronômetro na mesma transação.
create function public.finish_study_timer(
  p_id uuid,
  p_version integer,
  p_topic_id uuid,
  p_type text,
  p_studied_on date,
  p_duration_minutes integer,
  p_questions_answered integer,
  p_questions_correct integer,
  p_cycle_item_id uuid default null,
  p_cycle_item_version integer default null,
  p_keep_remainder boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_timer public.timer_state;
  v_saved public.study_sessions;
  v_block public.cycle_items;
  v_version integer := p_cycle_item_version;
  v_order jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('timer:' || v_user::text, 0));

  select * into v_saved from public.study_sessions s where s.id = p_id and s.user_id = v_user;
  if found then
    if (v_saved.topic_id, v_saved.type, v_saved.studied_on, v_saved.duration_minutes::integer,
        v_saved.questions_answered, v_saved.questions_correct)
      is distinct from
       (p_topic_id, p_type, p_studied_on, p_duration_minutes, p_questions_answered, p_questions_correct)
    then
      raise exception 'Cronômetro já finalizado.' using errcode = 'PT410';
    end if;
    return;
  end if;

  select * into v_timer from public.timer_state t where t.user_id = v_user and t.id = p_id;
  if not found then
    raise exception 'Cronômetro não encontrado.' using errcode = 'PT410';
  end if;
  if not v_timer.is_paused or v_timer.version is distinct from p_version then
    raise exception 'O Cronômetro mudou.' using errcode = 'PT412';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('cycle:' || v_timer.plan_id::text, 0));
  select * into v_block from public.cycle_items c
  where c.id = v_timer.cycle_item_id and c.status = 'pending';

  if v_block.id is distinct from p_cycle_item_id
    or (v_block.id is not null and v_block.version is distinct from p_cycle_item_version)
  then
    raise exception 'O Ciclo mudou.' using errcode = 'PT409';
  end if;

  -- Um Bloco reordenado durante a medição volta a ser o próximo.
  if v_block.id is not null then
    select jsonb_agg(
      jsonb_build_object('id', c.id, 'version', c.version)
      order by (c.id = v_block.id) desc, c.position
    ) into v_order
    from public.cycle_items c
    where c.plan_id = v_block.plan_id and c.round_number = v_block.round_number
      and c.status = 'pending';
    perform public.reorder_cycle_items(v_block.plan_id, v_block.round_number, v_order);
    select c.version into v_version from public.cycle_items c where c.id = v_block.id;
  end if;

  perform public.record_study_session(
    p_id, v_timer.plan_id, v_timer.subject_id, p_topic_id, p_type, p_studied_on,
    p_duration_minutes, p_questions_answered, p_questions_correct,
    p_cycle_item_id, v_version, p_keep_remainder
  );
  delete from public.timer_state t where t.user_id = v_user;
end;
$$;

create function public.discard_study_timer(p_id uuid, p_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_version integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('timer:' || v_user::text, 0));
  select t.version into v_version from public.timer_state t where t.user_id = v_user and t.id = p_id;
  if not found then
    return;
  end if;
  if v_version is distinct from p_version then
    raise exception 'O Cronômetro mudou.' using errcode = 'PT412';
  end if;
  delete from public.timer_state t where t.user_id = v_user;
end;
$$;

revoke all on function public.get_study_timer() from public, anon;
revoke all on function public.start_study_timer(uuid, uuid, uuid) from public, anon;
revoke all on function public.set_study_timer_paused(uuid, integer, boolean) from public, anon;
revoke all on function public.finish_study_timer(
  uuid, integer, uuid, text, date, integer, integer, integer, uuid, integer, boolean
) from public, anon;
revoke all on function public.discard_study_timer(uuid, integer) from public, anon;
grant execute on function public.get_study_timer() to authenticated;
grant execute on function public.start_study_timer(uuid, uuid, uuid) to authenticated;
grant execute on function public.set_study_timer_paused(uuid, integer, boolean) to authenticated;
grant execute on function public.finish_study_timer(
  uuid, integer, uuid, text, date, integer, integer, integer, uuid, integer, boolean
) to authenticated;
grant execute on function public.discard_study_timer(uuid, integer) to authenticated;
