-- Escritas com versão esperada obrigatória (RF01, RF02, RF03, RF04, RN09, RN25, RNF07)
-- Os GRANTs antigos continuam valendo durante a transição.

create function public.save_user_profile(p_user_id uuid, p_timezone text, p_version integer default null)
returns public.user_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.user_profiles;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then
    raise exception 'Perfil não encontrado.' using errcode = 'P0002';
  end if;

  if p_version is null then
    insert into public.user_profiles (user_id, timezone) values (p_user_id, p_timezone)
    on conflict (user_id) do nothing;
    select * into v_profile from public.user_profiles u where u.user_id = p_user_id;
    return v_profile;
  end if;

  select * into v_profile from public.user_profiles u where u.user_id = p_user_id for update;
  if not found then
    raise exception 'Perfil não encontrado.' using errcode = 'P0002';
  end if;
  if v_profile.version <> p_version then
    if v_profile.timezone = p_timezone then
      return v_profile;
    end if;
    raise exception 'O perfil mudou.' using errcode = 'PT409';
  end if;
  update public.user_profiles u set timezone = p_timezone where u.user_id = p_user_id
  returning * into v_profile;
  return v_profile;
end;
$$;

create function public.update_study_plan(p_id uuid, p_version integer, p_name text, p_exam_date date)
returns public.study_plans
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.study_plans;
begin
  select * into v_plan from public.study_plans p
  where p.id = p_id and p.user_id = auth.uid() and p.archived_at is null
  for update;
  if not found then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;
  if v_plan.version is distinct from p_version then
    if p_version is not null and (v_plan.name, v_plan.exam_date) is not distinct from (p_name, p_exam_date) then
      return v_plan;
    end if;
    raise exception 'O Plano mudou.' using errcode = 'PT409';
  end if;
  update public.study_plans p set name = p_name, exam_date = p_exam_date where p.id = p_id
  returning * into v_plan;
  return v_plan;
end;
$$;

create function public.create_subject(p_id uuid, p_plan_id uuid, p_name text, p_weight integer, p_difficulty integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_subject public.subjects;
begin
  perform pg_advisory_xact_lock(hashtextextended('cycle:' || p_plan_id::text, 0));
  if not exists (
    select 1 from public.study_plans p where p.id = p_plan_id and p.user_id = v_user and p.archived_at is null
  ) then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;

  select * into v_subject from public.subjects s where s.id = p_id and s.user_id = v_user for update;
  if not found then
    insert into public.subjects (id, user_id, plan_id, name, weight, difficulty)
    values (p_id, v_user, p_plan_id, p_name, p_weight, p_difficulty);
    return;
  end if;
  if v_subject.plan_id <> p_plan_id then
    perform private.reject_reuse();
  end if;
  if (v_subject.name, v_subject.weight::integer, v_subject.difficulty::integer)
    is not distinct from (p_name, p_weight, p_difficulty) then
    return;
  end if;
  -- Corrige uma criação cuja resposta se perdeu, desde que ninguém a tenha editado.
  perform public.update_subject(p_id, 1, p_name, p_weight, p_difficulty, null);
end;
$$;

-- Campos nulos mantêm o valor atual.
create function public.update_subject(
  p_id uuid, p_version integer, p_name text default null, p_weight integer default null,
  p_difficulty integer default null, p_is_active boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_plan uuid;
  v_subject public.subjects;
  v_name text;
  v_weight integer;
  v_difficulty integer;
  v_active boolean;
begin
  select s.plan_id into v_plan from public.subjects s where s.id = p_id and s.user_id = v_user;
  if not found then
    raise exception 'Disciplina não encontrada.' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('timer:' || v_user::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cycle:' || v_plan::text, 0));
  if not exists (select 1 from public.study_plans p where p.id = v_plan and p.archived_at is null) then
    raise exception 'Disciplina não encontrada.' using errcode = 'P0002';
  end if;
  perform 1 from public.subjects s where s.plan_id = v_plan order by s.id for update;
  select * into v_subject from public.subjects s where s.id = p_id;

  v_name := coalesce(p_name, v_subject.name);
  v_weight := coalesce(p_weight, v_subject.weight);
  v_difficulty := coalesce(p_difficulty, v_subject.difficulty);
  v_active := coalesce(p_is_active, v_subject.is_active);

  if v_subject.version is distinct from p_version then
    if p_version is not null
      and (v_subject.name, v_subject.weight::integer, v_subject.difficulty::integer, v_subject.is_active)
        = (v_name, v_weight, v_difficulty, v_active) then
      return;
    end if;
    raise exception 'A Disciplina mudou.' using errcode = 'PT409';
  end if;

  -- Fora das exceções da RN25, a mudança passa por recalculate_cycle.
  if (v_active <> v_subject.is_active
      or (v_subject.is_active and v_weight * v_difficulty <> v_subject.weight * v_subject.difficulty))
    and (v_active or exists (
      select 1 from public.subjects s where s.plan_id = v_plan and s.id <> p_id and s.is_active))
    and exists (
      select 1 from public.cycle_items c
      where c.plan_id = v_plan and c.status = 'pending'
        and not exists (select 1 from public.study_sessions ss where ss.cycle_item_id = c.id)
        and not exists (select 1 from public.timer_state t where t.cycle_item_id = c.id))
  then
    raise exception 'A mudança exige recalcular o Ciclo.' using errcode = 'PT409';
  end if;

  update public.subjects s
  set name = v_name, weight = v_weight, difficulty = v_difficulty, is_active = v_active
  where s.id = p_id;
end;
$$;

create function public.update_topic(p_id uuid, p_version integer, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic public.topics := public.lock_own_topic(p_id);
begin
  if v_topic.version is distinct from p_version then
    if p_version is not null and v_topic.name = p_name then
      return;
    end if;
    raise exception 'O Tópico mudou.' using errcode = 'PT409';
  end if;
  update public.topics t set name = p_name where t.id = p_id;
end;
$$;

create function public.create_topic(p_id uuid, p_subject_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_topic public.topics;
begin
  perform 1 from public.subjects s join public.study_plans p on p.id = s.plan_id
  where s.id = p_subject_id and s.user_id = v_user and p.archived_at is null
  for no key update of s;
  if not found then
    raise exception 'Disciplina não encontrada.' using errcode = 'P0002';
  end if;

  select * into v_topic from public.topics t where t.id = p_id and t.user_id = v_user;
  if not found then
    insert into public.topics (id, user_id, subject_id, name) values (p_id, v_user, p_subject_id, p_name);
    return;
  end if;
  if v_topic.subject_id <> p_subject_id then
    perform private.reject_reuse();
  end if;
  if v_topic.name is distinct from p_name then
    perform public.update_topic(p_id, 1, p_name);
  end if;
end;
$$;

create function public.save_weekly_availability(
  p_plan_id uuid, p_minutes integer[], p_block_minutes integer, p_review_minutes integer,
  p_version integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_current public.weekly_availability;
begin
  perform pg_advisory_xact_lock(hashtextextended('cycle:' || p_plan_id::text, 0));
  if not exists (
    select 1 from public.study_plans p where p.id = p_plan_id and p.user_id = v_user and p.archived_at is null
  ) then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;

  select * into v_current from public.weekly_availability a where a.plan_id = p_plan_id for update;
  if not found then
    if p_version is not null then
      raise exception 'Disponibilidade não encontrada.' using errcode = 'P0002';
    end if;
    insert into public.weekly_availability (plan_id, user_id, minutes, block_minutes, review_minutes)
    values (p_plan_id, v_user, p_minutes, p_block_minutes, p_review_minutes);
    return;
  end if;
  if v_current.version is distinct from p_version then
    if (v_current.minutes, v_current.block_minutes::integer, v_current.review_minutes::integer)
      = (p_minutes, p_block_minutes, p_review_minutes) then
      return;
    end if;
    raise exception 'A Disponibilidade mudou.' using errcode = 'PT409';
  end if;
  update public.weekly_availability a
  set minutes = p_minutes, block_minutes = p_block_minutes, review_minutes = p_review_minutes
  where a.plan_id = p_plan_id;
end;
$$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'save_user_profile', 'update_study_plan', 'create_subject', 'update_subject',
      'create_topic', 'update_topic', 'save_weekly_availability')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

-- Índices que acompanham a ordenação das consultas paginadas.
create index subjects_plan_position_idx on public.subjects (plan_id, position);
create index reviews_pending_page_idx on public.reviews (plan_id, due_on, created_at, id) where status = 'pending';
drop index public.reviews_pending_idx;
create index study_sessions_page_idx on public.study_sessions (plan_id, studied_on desc, created_at desc, id);
drop index public.study_sessions_plan_idx;
