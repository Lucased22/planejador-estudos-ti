-- Regras conferidas no banco, cotas por conta e limite de frequência (RN09, RN19, RN22, RN24, RN25, RN29, RNF09)
-- Códigos: PT413 cota, PT422 regra violada, PT429 frequência. As mensagens são exibidas ao usuário.

create schema private;
revoke all on schema private from public, anon, authenticated;

alter function public.handle_user_profiles_updated_at() set search_path = '';
alter function public.handle_user_profiles_timezone() set search_path = '';
alter function public.is_valid_timezone(text) set search_path = '';

create table private.rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  hits integer not null,
  primary key (user_id, action)
);

create table private.restore_requests (
  user_id uuid not null references auth.users (id) on delete cascade,
  restore_id uuid not null,
  content_hash text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, restore_id)
);

alter table private.rate_limits enable row level security;
alter table private.restore_requests enable row level security;

-- Sem perfil salvo, aceita qualquer dia que seja hoje em algum fuso.
create function private.user_today(p_user uuid, p_fallback_hours integer)
returns date
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select (now() at time zone u.timezone)::date from public.user_profiles u where u.user_id = p_user),
    ((now() at time zone 'UTC') + make_interval(hours => p_fallback_hours))::date
  );
$$;

create function private.check_not_future(p_user uuid, p_date date, p_message text)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_date > private.user_today(p_user, 14) then
    raise exception '%', p_message using errcode = 'PT422';
  end if;
end;
$$;

create function private.reject_reuse()
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Uma tentativa anterior já foi gravada com outros dados. Recarregue a página para conferir.'
    using errcode = 'PT422';
end;
$$;

create function private.quota_limit(p_table text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_table
    when 'study_plans' then 50
    when 'subjects' then 1000
    when 'topics' then 20000
    when 'cycle_items' then 50000
    when 'study_sessions' then 30000
    when 'topic_completions' then 20000
    when 'reviews' then 50000
  end;
$$;

create function private.check_quota(p_table text, p_user uuid, p_adding bigint default 0)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := private.quota_limit(p_table);
  v_count bigint;
  v_label text := case p_table
    when 'study_plans' then 'Planos'
    when 'subjects' then 'Disciplinas'
    when 'topics' then 'Tópicos'
    when 'cycle_items' then 'Blocos'
    when 'study_sessions' then 'Sessões'
    when 'topic_completions' then 'conclusões de Tópico'
    when 'reviews' then 'Revisões'
  end;
begin
  execute format('select count(*) from (select 1 from public.%I where user_id = $1 limit $2) x', p_table)
    into v_count using p_user, v_limit + 1;
  if v_count + p_adding > v_limit then
    raise exception 'Sua conta atingiu o limite de % %. Exclua um Plano arquivado para liberar espaço.',
      v_limit, v_label using errcode = 'PT413';
  end if;
end;
$$;

create function private.enforce_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  for v_user in select distinct n.user_id from inserted n order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('quota:' || tg_table_name || ':' || v_user::text, 0));
    perform private.check_quota(tg_table_name, v_user);
  end loop;
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['study_plans', 'subjects', 'topics', 'cycle_items', 'study_sessions', 'topic_completions', 'reviews']
  loop
    execute format('create trigger enforce_quota after insert on public.%I referencing new table as inserted for each statement execute function private.enforce_quota()', t);
  end loop;
end;
$$;

create function private.consume_rate(p_action text, p_limit integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_hits integer;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;
  insert into private.rate_limits as r (user_id, action, window_start, hits)
  values (v_user, p_action, now(), 1)
  on conflict (user_id, action) do update set
    window_start = case when r.window_start < now() - interval '1 hour' then now() else r.window_start end,
    hits = case when r.window_start < now() - interval '1 hour' then 1 else r.hits + 1 end
  returning r.hits into v_hits;
  if v_hits > p_limit then
    raise exception 'Você fez esta operação muitas vezes na última hora. Aguarde um pouco e tente novamente.'
      using errcode = 'PT429';
  end if;
end;
$$;

-- Uma Revisão só pode apontar para uma Sessão do mesmo Plano.
alter table public.study_sessions add constraint study_sessions_id_plan_id_key unique (id, plan_id);
alter table public.reviews
  drop constraint reviews_session_id_fkey,
  add constraint reviews_session_id_plan_id_fkey foreign key (session_id, plan_id)
    references public.study_sessions (id, plan_id) on delete set null (session_id);

create or replace function public.create_study_plan(p_id uuid, p_name text, p_exam_date date default null)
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
    if (v_plan.name, v_plan.exam_date) is distinct from (btrim(p_name), p_exam_date) then
      perform private.reject_reuse();
    end if;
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

create or replace function public.create_study_plan_from_model(
  p_id uuid,
  p_name text,
  p_subjects jsonb,
  p_exam_date date default null
)
returns public.study_plans
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_plan public.study_plans;
  v_subject jsonb;
  v_subject_id uuid;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  -- Mesma trava de create_study_plan, para que a repetição enxergue o Plano já criado.
  perform pg_advisory_xact_lock(hashtextextended('study_plans:' || v_user::text, 0));

  select * into v_plan from public.study_plans where id = p_id and user_id = v_user;
  if found then
    if (v_plan.name, v_plan.exam_date) is distinct from (btrim(p_name), p_exam_date)
      or (select array_agg(s.name order by s.position) from public.subjects s where s.plan_id = p_id)
        is distinct from (select array_agg(btrim(e.value ->> 'name') order by e.ordinality)
          from jsonb_array_elements(case when jsonb_typeof(p_subjects) = 'array' then p_subjects else '[]' end) with ordinality e)
    then
      raise exception 'Uma tentativa anterior já foi gravada com outros dados. Recarregue a página para conferir.'
        using errcode = 'PT422';
    end if;
    return v_plan;
  end if;

  if jsonb_typeof(p_subjects) is distinct from 'array' then
    raise exception 'Lista de disciplinas inválida.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_subjects) not between 1 and 40 then
    raise exception 'O modelo deve ter de 1 a 40 disciplinas.' using errcode = '22023';
  end if;

  v_plan := public.create_study_plan(p_id, p_name, p_exam_date);

  for v_subject in
    select value from jsonb_array_elements(p_subjects) with ordinality order by ordinality
  loop
    if jsonb_typeof(v_subject -> 'topics') is distinct from 'array' then
      raise exception 'Lista de tópicos inválida.' using errcode = '22023';
    end if;
    if jsonb_array_length(v_subject -> 'topics') not between 1 and 150 then
      raise exception 'Cada disciplina deve ter de 1 a 150 tópicos.' using errcode = '22023';
    end if;

    v_subject_id := gen_random_uuid();
    insert into public.subjects (id, plan_id, name, weight, difficulty)
    values (
      v_subject_id,
      p_id,
      btrim(v_subject ->> 'name'),
      (v_subject ->> 'weight')::smallint,
      (v_subject ->> 'difficulty')::smallint
    );

    insert into public.topics (id, subject_id, name)
    select gen_random_uuid(), v_subject_id, btrim(value)
    from jsonb_array_elements_text(v_subject -> 'topics') with ordinality
    order by ordinality;
  end loop;

  return v_plan;
end;
$$;

create or replace function public.create_cycle_round(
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
  v_availability public.weekly_availability;
  v_total integer;
  v_active integer;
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

  select * into v_availability
  from public.weekly_availability where plan_id = p_plan_id for share;
  v_version := v_availability.version;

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

  -- Sete dias de 1440 minutos em Blocos de 15 minutos.
  if jsonb_array_length(p_blocks) > 672 then
    raise exception 'A Volta tem Blocos demais.' using errcode = 'PT422';
  end if;
  select coalesce(sum(m), 0) into v_total from unnest(v_availability.minutes) m;
  if v_total = 0 then
    raise exception 'Informe tempo disponível em pelo menos um dia da semana.' using errcode = 'PT422';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_blocks) as b(duration_minutes integer)
    where b.duration_minutes is distinct from v_availability.block_minutes::integer
  ) then
    raise exception 'A duração dos Blocos não confere com a Disponibilidade.' using errcode = 'PT422';
  end if;

  perform 1 from public.subjects s where s.plan_id = p_plan_id order by s.id for share;
  select count(*) into v_active from public.subjects s where s.plan_id = p_plan_id and s.is_active;
  -- Estas divergências costumam vir de Disciplinas alteradas em outro dispositivo.
  if v_active = 0
    or jsonb_array_length(p_blocks) <> greatest(v_total / v_availability.block_minutes, v_active)
    or exists (
      select 1 from jsonb_to_recordset(p_blocks) as b(subject_id uuid)
      where not exists (
        select 1 from public.subjects s where s.id = b.subject_id and s.plan_id = p_plan_id and s.is_active
      )
    )
    or (select count(distinct b.subject_id) from jsonb_to_recordset(p_blocks) as b(subject_id uuid)) <> v_active
  then
    raise exception 'As Disciplinas mudaram.' using errcode = 'PT409';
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

create or replace function public.recalculate_cycle(
  p_plan_id uuid,
  p_round_number integer,
  p_subject_id uuid,
  p_name text,
  p_weight integer,
  p_difficulty integer,
  p_is_active boolean,
  p_subjects jsonb,
  p_items jsonb,
  p_blocks jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_subject public.subjects;
  v_version integer;
  v_replaced uuid[];
  v_slots integer[];
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('timer:' || v_user::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cycle:' || p_plan_id::text, 0));

  if not exists (
    select 1 from public.study_plans p
    where p.id = p_plan_id and p.user_id = v_user and p.archived_at is null
  ) then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_subjects) is distinct from 'array'
    or jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_typeof(p_blocks) is distinct from 'array'
  then
    raise exception 'Recálculo inválido.' using errcode = '22023';
  end if;

  perform 1 from public.subjects s where s.plan_id = p_plan_id order by s.id for update;
  select * into v_subject from public.subjects s
  where s.id = p_subject_id and s.plan_id = p_plan_id;
  if not found then
    raise exception 'Disciplina não encontrada.' using errcode = 'P0002';
  end if;

  select r.version into v_version
  from jsonb_to_recordset(p_subjects) as r(id uuid, version integer)
  where r.id = p_subject_id;

  -- Repetição de uma gravação cuja resposta se perdeu.
  if v_subject.version <> v_version
    and (v_subject.name, v_subject.weight, v_subject.difficulty, v_subject.is_active)
      is not distinct from (p_name, p_weight, p_difficulty, p_is_active)
  then
    return;
  end if;

  perform 1 from public.cycle_items c
  where c.plan_id = p_plan_id and c.status = 'pending' for update;

  if v_version is null
    or p_round_number is distinct from (
      select max(c.round_number) from public.cycle_items c where c.plan_id = p_plan_id
    )
    or jsonb_array_length(p_subjects) <> (select count(*) from public.subjects s where s.plan_id = p_plan_id)
    or exists (
      select s.id, s.version from public.subjects s where s.plan_id = p_plan_id
      except
      select r.id, r.version from jsonb_to_recordset(p_subjects) as r(id uuid, version integer)
    )
    or jsonb_array_length(p_items) <> (
      select count(*) from public.cycle_items c where c.plan_id = p_plan_id and c.status = 'pending'
    )
    or exists (
      select c.id, c.version from public.cycle_items c
      where c.plan_id = p_plan_id and c.status = 'pending'
      except
      select r.id, r.version from jsonb_to_recordset(p_items) as r(id uuid, version integer)
    )
  then
    raise exception 'O Ciclo ou as Disciplinas mudaram.' using errcode = 'PT409';
  end if;

  -- Apagar um Bloco ligado a uma Sessão ou ao Cronômetro alteraria esse vínculo.
  select coalesce(array_agg(c.id), '{}'), coalesce(array_agg(c.position order by c.position), '{}')
  into v_replaced, v_slots
  from public.cycle_items c
  where c.plan_id = p_plan_id and c.round_number = p_round_number and c.status = 'pending'
    and not exists (select 1 from public.study_sessions ss where ss.cycle_item_id = c.id)
    and not exists (select 1 from public.timer_state t where t.cycle_item_id = c.id);

  if cardinality(v_slots) = 0 or jsonb_array_length(p_blocks) <> cardinality(v_slots) then
    raise exception 'O Ciclo mudou.' using errcode = 'PT409';
  end if;

  update public.subjects s set
    name = p_name, weight = p_weight, difficulty = p_difficulty, is_active = p_is_active
  where s.id = p_subject_id;

  if exists (
    select 1 from jsonb_to_recordset(p_blocks) as b(subject_id uuid)
    where not exists (
      select 1 from public.subjects s
      where s.id = b.subject_id and s.plan_id = p_plan_id and s.is_active
    )
  ) then
    raise exception 'Disciplina inválida no recálculo.' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_blocks) as b(duration_minutes integer)
    where b.duration_minutes is distinct from (
      select max(c.duration_minutes)::integer from public.cycle_items c
      where c.plan_id = p_plan_id and c.round_number = p_round_number
    )
  ) then
    raise exception 'A duração dos Blocos não confere com a Volta atual.' using errcode = 'PT422';
  end if;

  delete from public.cycle_items c where c.id = any (v_replaced);

  insert into public.cycle_items (user_id, plan_id, subject_id, round_number, position, duration_minutes)
  select
    v_user,
    p_plan_id,
    (e.value ->> 'subject_id')::uuid,
    p_round_number,
    v_slots[e.ordinality::integer],
    (e.value ->> 'duration_minutes')::smallint
  from jsonb_array_elements(p_blocks) with ordinality as e(value, ordinality);
end;
$$;

create or replace function public.record_study_session(
  p_id uuid,
  p_plan_id uuid,
  p_subject_id uuid,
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
  v_block public.cycle_items;
  v_saved public.study_sessions;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('cycle:' || p_plan_id::text, 0));

  select * into v_saved from public.study_sessions where id = p_id and user_id = v_user;
  if found then
    if (v_saved.plan_id, v_saved.subject_id, v_saved.topic_id, v_saved.cycle_item_id, v_saved.type,
        v_saved.studied_on, v_saved.duration_minutes::integer, v_saved.questions_answered, v_saved.questions_correct)
      is distinct from
       (p_plan_id, p_subject_id, p_topic_id, p_cycle_item_id, p_type,
        p_studied_on, p_duration_minutes, p_questions_answered, p_questions_correct)
    then
      perform private.reject_reuse();
    end if;
    return;
  end if;

  if not exists (
    select 1 from public.study_plans
    where id = p_plan_id and user_id = v_user and archived_at is null
  ) then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;

  perform private.check_not_future(v_user, p_studied_on, 'A data da Sessão não pode estar no futuro. Confira a data e o fuso horário do Perfil.');

  if p_cycle_item_id is not null then
    select * into v_block from public.cycle_items
    where plan_id = p_plan_id and status = 'pending'
    order by round_number, position
    limit 1
    for update;

    if not found
      or v_block.id <> p_cycle_item_id
      or v_block.version is distinct from p_cycle_item_version
      or v_block.subject_id is distinct from p_subject_id
    then
      raise exception 'O Ciclo mudou.' using errcode = 'PT409';
    end if;
  end if;

  insert into public.study_sessions (
    id, user_id, plan_id, subject_id, topic_id, cycle_item_id, type, studied_on,
    duration_minutes, questions_answered, questions_correct
  ) values (
    p_id, v_user, p_plan_id, p_subject_id, p_topic_id, p_cycle_item_id, p_type, p_studied_on,
    p_duration_minutes, p_questions_answered, p_questions_correct
  );

  if p_cycle_item_id is not null then
    if p_keep_remainder and p_duration_minutes < v_block.duration_minutes then
      update public.cycle_items
      set duration_minutes = duration_minutes - p_duration_minutes
      where id = v_block.id;
    else
      update public.cycle_items set status = 'completed' where id = v_block.id;
    end if;
  end if;
end;
$$;

create or replace function public.update_study_session(
  p_id uuid,
  p_version integer,
  p_topic_id uuid,
  p_type text,
  p_studied_on date,
  p_duration_minutes integer,
  p_questions_answered integer,
  p_questions_correct integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.study_sessions;
begin
  select s.* into v_session
  from public.study_sessions s
  join public.study_plans p on p.id = s.plan_id
  where s.id = p_id and s.user_id = auth.uid() and p.archived_at is null
  for update of s;

  if not found then
    raise exception 'Sessão não encontrada.' using errcode = 'P0002';
  end if;

  if (v_session.topic_id, v_session.type, v_session.studied_on, v_session.duration_minutes::integer,
      v_session.questions_answered, v_session.questions_correct)
    is not distinct from
     (p_topic_id, p_type, p_studied_on, p_duration_minutes, p_questions_answered, p_questions_correct)
  then
    return;
  end if;

  if v_session.version is distinct from p_version then
    raise exception 'A Sessão mudou.' using errcode = 'PT409';
  end if;

  if p_studied_on is distinct from v_session.studied_on then
    perform private.check_not_future(v_session.user_id, p_studied_on, 'A data da Sessão não pode estar no futuro. Confira a data e o fuso horário do Perfil.');
  end if;

  update public.study_sessions set
    topic_id = p_topic_id,
    type = p_type,
    studied_on = p_studied_on,
    duration_minutes = p_duration_minutes,
    questions_answered = p_questions_answered,
    questions_correct = p_questions_correct
  where id = p_id;
end;
$$;

create or replace function public.start_study_timer(p_id uuid, p_plan_id uuid, p_cycle_item_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_block public.cycle_items;
  v_existing public.timer_state;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('timer:' || v_user::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cycle:' || p_plan_id::text, 0));

  select t.* into v_existing from public.timer_state t where t.user_id = v_user;
  if found then
    if v_existing.id = p_id then
      if (v_existing.plan_id, v_existing.cycle_item_id) is distinct from (p_plan_id, p_cycle_item_id) then
        perform private.reject_reuse();
      end if;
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

create or replace function public.complete_topic(
  p_completion_id uuid,
  p_topic_id uuid,
  p_version integer,
  p_completed_on date,
  p_reviews jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic public.topics := public.lock_own_topic(p_topic_id);
  v_plan uuid;
  v_saved public.topic_completions;
  v_intervals integer[];
  v_given integer[];
begin
  select * into v_saved from public.topic_completions c
  where c.id = p_completion_id and c.user_id = v_topic.user_id;
  if found then
    if (v_saved.topic_id, v_saved.completed_on) is distinct from (p_topic_id, p_completed_on) then
      perform private.reject_reuse();
    end if;
    return;
  end if;
  if v_topic.version is distinct from p_version or v_topic.status <> 'pending' then
    raise exception 'O Tópico mudou.' using errcode = 'PT409';
  end if;
  if jsonb_typeof(p_reviews) is distinct from 'array' or jsonb_array_length(p_reviews) not between 1 and 10 then
    raise exception 'Lista de revisões inválida.' using errcode = '22023';
  end if;

  select s.plan_id into v_plan from public.subjects s where s.id = v_topic.subject_id;
  perform private.check_not_future(v_topic.user_id, p_completed_on,
    'A data de conclusão não pode estar no futuro. Confira o relógio do dispositivo e o fuso horário do Perfil.');

  select array_agg(i::integer order by i) into v_intervals
  from public.review_settings r, unnest(r.intervals) i where r.plan_id = v_plan;
  v_intervals := coalesce(v_intervals, array[1, 7, 30]);
  select array_agg(r.interval_days order by r.interval_days) into v_given
  from jsonb_to_recordset(p_reviews) as r(interval_days integer);
  if v_given is distinct from v_intervals then
    raise exception 'Os intervalos de Revisão mudaram.' using errcode = 'PT409';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_reviews) as r(interval_days integer, due_on date)
    where r.due_on is distinct from p_completed_on + r.interval_days
  ) then
    raise exception 'Os vencimentos das Revisões não conferem com os intervalos.' using errcode = 'PT422';
  end if;

  update public.topics set status = 'completed' where id = p_topic_id;
  insert into public.topic_completions (id, user_id, plan_id, subject_id, topic_id, completed_on)
  values (p_completion_id, v_topic.user_id, v_plan, v_topic.subject_id, p_topic_id, p_completed_on);
  insert into public.reviews (id, user_id, plan_id, subject_id, topic_id, completion_id, interval_days, due_on)
  select r.id, v_topic.user_id, v_plan, v_topic.subject_id, p_topic_id, p_completion_id,
    r.interval_days, r.due_on
  from jsonb_to_recordset(p_reviews) as r(id uuid, interval_days smallint, due_on date);
end;
$$;

create or replace function public.update_review(p_id uuid, p_version integer, p_due_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_review public.reviews := public.lock_own_review(p_id);
begin
  if (p_due_on is null and v_review.status = 'dismissed')
    or (p_due_on is not null and v_review.status = 'pending' and v_review.due_on = p_due_on)
  then
    return;
  end if;
  if v_review.version is distinct from p_version or v_review.status <> 'pending' then
    raise exception 'A Revisão mudou.' using errcode = 'PT409';
  end if;
  if p_due_on is null then
    update public.reviews set status = 'dismissed' where id = p_id;
  else
    if p_due_on <= v_review.due_on or p_due_on <= private.user_today(v_review.user_id, -12) then
      raise exception 'Escolha uma data depois de hoje e do vencimento atual.' using errcode = 'PT422';
    end if;
    update public.reviews set due_on = p_due_on where id = p_id;
  end if;
end;
$$;

create or replace function public.complete_review(
  p_id uuid,
  p_version integer,
  p_session_id uuid,
  p_topic_id uuid,
  p_studied_on date,
  p_duration_minutes integer,
  p_questions_answered integer,
  p_questions_correct integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_review public.reviews;
begin
  select r.* into v_review from public.reviews r where r.id = p_id and r.user_id = auth.uid();
  if not found then
    raise exception 'Revisão não encontrada.' using errcode = 'P0002';
  end if;
  -- Mesma ordem de travas de record_study_session.
  perform pg_advisory_xact_lock(hashtextextended('cycle:' || v_review.plan_id::text, 0));
  v_review := public.lock_own_review(p_id);

  if v_review.session_id = p_session_id then
    if not exists (
      select 1 from public.study_sessions s
      where s.id = p_session_id
        and (s.topic_id, s.studied_on, s.duration_minutes::integer, s.questions_answered, s.questions_correct)
          is not distinct from
          (p_topic_id, p_studied_on, p_duration_minutes, p_questions_answered, p_questions_correct)
    ) then
      perform private.reject_reuse();
    end if;
    return;
  end if;
  if v_review.version is distinct from p_version or v_review.status <> 'pending' then
    raise exception 'A Revisão mudou.' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.study_sessions s where s.id = p_session_id) then
    raise exception 'Sessão já existente.' using errcode = '23505';
  end if;

  perform public.record_study_session(
    p_session_id, v_review.plan_id, v_review.subject_id, p_topic_id, 'review',
    p_studied_on, p_duration_minutes, p_questions_answered, p_questions_correct
  );
  update public.reviews set status = 'completed', session_id = p_session_id where id = p_id;
end;
$$;

create or replace function private.export_snapshot()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'format', 'planejador-estudos-ti/export',
    'schema_version', 1,
    'exported_at', now(),
    'profile', (
      select jsonb_build_object('timezone', u.timezone)
      from public.user_profiles u where u.user_id = (select auth.uid())
    ),
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'exam_date', p.exam_date,
        'is_active', p.is_active,
        'archived_at', p.archived_at,
        'created_at', p.created_at,
        'availability', (
          select jsonb_build_object(
            'minutes', a.minutes, 'block_minutes', a.block_minutes, 'review_minutes', a.review_minutes)
          from public.weekly_availability a where a.plan_id = p.id
        ),
        'review_intervals', (
          select to_jsonb(r.intervals) from public.review_settings r where r.plan_id = p.id
        ),
        'subjects', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', s.id, 'name', s.name, 'weight', s.weight, 'difficulty', s.difficulty,
            'is_active', s.is_active,
            'topics', coalesce((
              select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'status', t.status)
                order by t.position)
              from public.topics t where t.subject_id = s.id
            ), '[]'::jsonb)
          ) order by s.position)
          from public.subjects s where s.plan_id = p.id
        ), '[]'::jsonb),
        'cycle_items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', c.id, 'subject_id', c.subject_id, 'round_number', c.round_number,
            'position', c.position, 'duration_minutes', c.duration_minutes, 'status', c.status
          ) order by c.round_number, c.position)
          from public.cycle_items c where c.plan_id = p.id
        ), '[]'::jsonb),
        'study_sessions', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', ss.id, 'subject_id', ss.subject_id, 'topic_id', ss.topic_id,
            'cycle_item_id', ss.cycle_item_id, 'type', ss.type, 'studied_on', ss.studied_on,
            'duration_minutes', ss.duration_minutes, 'questions_answered', ss.questions_answered,
            'questions_correct', ss.questions_correct, 'created_at', ss.created_at
          ) order by ss.studied_on, ss.created_at, ss.id)
          from public.study_sessions ss where ss.plan_id = p.id
        ), '[]'::jsonb),
        'topic_completions', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', tc.id, 'subject_id', tc.subject_id, 'topic_id', tc.topic_id,
            'completed_on', tc.completed_on
          ) order by tc.completed_on, tc.created_at, tc.id)
          from public.topic_completions tc where tc.plan_id = p.id
        ), '[]'::jsonb),
        'reviews', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', r.id, 'subject_id', r.subject_id, 'topic_id', r.topic_id,
            'completion_id', r.completion_id, 'interval_days', r.interval_days,
            'due_on', r.due_on, 'status', r.status, 'session_id', r.session_id
          ) order by r.due_on, r.interval_days, r.id)
          from public.reviews r where r.plan_id = p.id
        ), '[]'::jsonb)
      ) order by p.created_at, p.id)
      from public.study_plans p where p.user_id = (select auth.uid())
    ), '[]'::jsonb)
  );
$$;

-- A cópia continua sendo lida com os privilégios de quem chama, sujeita à RLS.
create or replace function public.export_user_data()
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  perform private.consume_rate('export', 30);
  return private.export_snapshot();
end;
$$;

-- Confere contagens e vínculos antes de qualquer gravação. Datas históricas são aceitas.
create function private.check_restore(p_user uuid, p_plans jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_plan jsonb;
  v_key text;
  v_bad boolean;
begin
  perform private.check_quota('study_plans', p_user, jsonb_array_length(p_plans));
  if exists (
    select 1 from jsonb_array_elements(p_plans) e
    group by (e.value ->> 'id')::uuid having count(*) > 1 or (e.value ->> 'id')::uuid is null
  ) then
    raise exception 'Exportação inválida.' using errcode = '22023';
  end if;

  for v_plan in select e.value from jsonb_array_elements(p_plans) e loop
    foreach v_key in array array['subjects', 'cycle_items', 'study_sessions', 'topic_completions', 'reviews'] loop
      if jsonb_typeof(v_plan -> v_key) is distinct from 'array' then
        raise exception 'Exportação inválida.' using errcode = '22023';
      end if;
    end loop;
    if exists (
      select 1 from jsonb_array_elements(v_plan -> 'subjects') s
      where jsonb_typeof(s.value -> 'topics') is distinct from 'array'
    ) then
      raise exception 'Exportação inválida.' using errcode = '22023';
    end if;
  end loop;

  perform private.check_quota('subjects', p_user, (select coalesce(sum(jsonb_array_length(e -> 'subjects')), 0) from jsonb_array_elements(p_plans) e));
  perform private.check_quota('topics', p_user, (select coalesce(sum(jsonb_array_length(s -> 'topics')), 0) from jsonb_array_elements(p_plans) e, jsonb_array_elements(e -> 'subjects') s));
  foreach v_key in array array['cycle_items', 'study_sessions', 'topic_completions', 'reviews'] loop
    perform private.check_quota(v_key, p_user, (select coalesce(sum(jsonb_array_length(e -> v_key)), 0) from jsonb_array_elements(p_plans) e));
  end loop;

  for v_plan in select e.value from jsonb_array_elements(p_plans) e loop
    with
      s as materialized (select * from jsonb_to_recordset(v_plan -> 'subjects') as x(id uuid)),
      t as materialized (
        select (x.value ->> 'id')::uuid as id, (e.value ->> 'id')::uuid as subject_id
        from jsonb_array_elements(v_plan -> 'subjects') e, jsonb_array_elements(e.value -> 'topics') x),
      b as materialized (select * from jsonb_to_recordset(v_plan -> 'cycle_items') as x(id uuid, subject_id uuid)),
      ss as materialized (select * from jsonb_to_recordset(v_plan -> 'study_sessions') as x(id uuid, subject_id uuid, topic_id uuid, cycle_item_id uuid)),
      c as materialized (select * from jsonb_to_recordset(v_plan -> 'topic_completions') as x(id uuid, subject_id uuid, topic_id uuid)),
      r as materialized (select * from jsonb_to_recordset(v_plan -> 'reviews') as x(id uuid, subject_id uuid, topic_id uuid, completion_id uuid, session_id uuid)),
      ids as (
        select 's' k, id from s union all select 't', id from t union all select 'b', id from b
        union all select 'ss', id from ss union all select 'c', id from c union all select 'r', id from r),
      owned as (
        select subject_id, null::uuid topic_id from b union all select subject_id, topic_id from ss
        union all select subject_id, topic_id from c union all select subject_id, topic_id from r)
    select
      exists (select 1 from ids group by k, id having count(*) > 1 or id is null)
      or exists (select 1 from owned o where not exists (select 1 from s where s.id = o.subject_id))
      or exists (select 1 from owned o where o.topic_id is not null
        and not exists (select 1 from t where t.id = o.topic_id and t.subject_id = o.subject_id))
      or exists (select 1 from ss where ss.cycle_item_id is not null
        and not exists (select 1 from b where b.id = ss.cycle_item_id))
      or exists (select 1 from r where not exists (
        select 1 from c where c.id = r.completion_id and c.topic_id = r.topic_id))
      or exists (select 1 from r where r.session_id is not null
        and not exists (select 1 from ss where ss.id = r.session_id))
    into v_bad;
    if v_bad then
      raise exception 'Vínculos inválidos na Exportação.' using errcode = '22023';
    end if;
  end loop;
end;
$$;

create or replace function public.restore_user_data(p_restore_id uuid, p_plans jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_base text;
  v_seed text;
  v_plan jsonb;
  v_id uuid;
  v_active uuid;
  v_key text;
  v_intervals smallint[];
  v_hash text;
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;
  if p_restore_id is null or jsonb_typeof(p_plans) is distinct from 'array' then
    raise exception 'Exportação inválida.' using errcode = '22023';
  end if;
  if octet_length(p_plans::text) > 30 * 1024 * 1024 then
    raise exception 'Exportação grande demais.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_plans) = 0 then
    raise exception 'Exportação sem planos.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('study_plans:' || v_user::text, 0));
  v_base := v_user::text || ':' || p_restore_id::text;

  -- Repetição de uma restauração cuja resposta se perdeu.
  select r.content_hash into v_hash from private.restore_requests r
  where r.user_id = v_user and r.restore_id = p_restore_id;
  if found then
    if v_hash <> md5(p_plans::text) then
      perform private.reject_reuse();
    end if;
    return;
  end if;
  if exists (
    select 1 from public.study_plans p
    join jsonb_array_elements(p_plans) e
      on p.id = public.restored_id(v_base, 'plan', (e.value ->> 'id')::uuid)
    where p.user_id = v_user
  ) then
    return;
  end if;

  perform private.consume_rate('restore', 10);
  perform private.check_restore(v_user, p_plans);
  delete from private.restore_requests r where r.user_id = v_user and r.created_at < now() - interval '30 days';
  insert into private.restore_requests (user_id, restore_id, content_hash)
  values (v_user, p_restore_id, md5(p_plans::text));

  if not exists (select 1 from public.study_plans p where p.user_id = v_user and p.is_active) then
    select (e.value ->> 'id')::uuid into v_active
    from jsonb_array_elements(p_plans) with ordinality e
    where e.value ->> 'archived_at' is null
    order by (e.value ->> 'is_active')::boolean desc nulls last, e.ordinality
    limit 1;
  end if;

  for v_plan in
    select e.value from jsonb_array_elements(p_plans) with ordinality e order by e.ordinality
  loop
    foreach v_key in array array['subjects', 'cycle_items', 'study_sessions', 'topic_completions', 'reviews']
    loop
      if jsonb_typeof(v_plan -> v_key) is distinct from 'array' then
        raise exception 'Exportação inválida.' using errcode = '22023';
      end if;
    end loop;

    if exists (
      select 1 from jsonb_to_recordset(v_plan -> 'cycle_items') as c(round_number integer, status text)
      where c.round_number > 1000000 or (c.status = 'pending' and c.round_number < (
        select max((x.value ->> 'round_number')::integer)
        from jsonb_array_elements(v_plan -> 'cycle_items') x
      ))
    ) then
      raise exception 'Ciclo inválido.' using errcode = '22023';
    end if;

    v_id := public.restored_id(v_base, 'plan', (v_plan ->> 'id')::uuid);
    v_seed := v_id::text;

    insert into public.study_plans (id, user_id, name, exam_date, is_active, archived_at, created_at)
    values (
      v_id, v_user, v_plan ->> 'name', (v_plan ->> 'exam_date')::date,
      coalesce((v_plan ->> 'id')::uuid = v_active, false),
      (v_plan ->> 'archived_at')::timestamptz,
      coalesce((v_plan ->> 'created_at')::timestamptz, clock_timestamp())
    );

    if jsonb_typeof(v_plan -> 'availability') = 'object' then
      insert into public.weekly_availability (plan_id, user_id, minutes, block_minutes, review_minutes)
      select v_id, v_user, a.minutes, a.block_minutes, a.review_minutes
      from jsonb_to_record(v_plan -> 'availability')
        as a(minutes integer[], block_minutes smallint, review_minutes smallint);
    end if;

    if jsonb_typeof(v_plan -> 'review_intervals') = 'array' then
      select array_agg(i::smallint order by n) into v_intervals
      from jsonb_array_elements_text(v_plan -> 'review_intervals') with ordinality x(i, n);
      if (select count(distinct i) from unnest(v_intervals) i) <> coalesce(cardinality(v_intervals), 0) then
        raise exception 'Intervalos inválidos.' using errcode = '22023';
      end if;
      insert into public.review_settings (plan_id, user_id, intervals) values (v_id, v_user, v_intervals);
    end if;

    insert into public.subjects (id, user_id, plan_id, name, weight, difficulty, is_active)
    select public.restored_id(v_seed, 'subject', s.id), v_user, v_id, s.name, s.weight, s.difficulty, s.is_active
    from jsonb_array_elements(v_plan -> 'subjects') with ordinality e,
      jsonb_to_record(e.value) as s(id uuid, name text, weight smallint, difficulty smallint, is_active boolean)
    order by e.ordinality;

    insert into public.topics (id, user_id, subject_id, name, status)
    select public.restored_id(v_seed, 'topic', t.id), v_user,
      public.restored_id(v_seed, 'subject', (e.value ->> 'id')::uuid), t.name, t.status
    from jsonb_array_elements(v_plan -> 'subjects') with ordinality e,
      jsonb_array_elements(e.value -> 'topics') with ordinality x,
      jsonb_to_record(x.value) as t(id uuid, name text, status text)
    order by e.ordinality, x.ordinality;

    insert into public.cycle_items (id, user_id, plan_id, subject_id, round_number, position, duration_minutes, status)
    select public.restored_id(v_seed, 'block', c.id), v_user, v_id,
      public.restored_id(v_seed, 'subject', c.subject_id),
      c.round_number, c.position, c.duration_minutes, c.status
    from jsonb_to_recordset(v_plan -> 'cycle_items') as c(
      id uuid, subject_id uuid, round_number integer, position integer,
      duration_minutes smallint, status text);

    insert into public.study_sessions (
      id, user_id, plan_id, subject_id, topic_id, cycle_item_id, type, studied_on,
      duration_minutes, questions_answered, questions_correct, created_at)
    select public.restored_id(v_seed, 'session', s.id), v_user, v_id,
      public.restored_id(v_seed, 'subject', s.subject_id),
      public.restored_id(v_seed, 'topic', s.topic_id),
      public.restored_id(v_seed, 'block', s.cycle_item_id),
      s.type, s.studied_on, s.duration_minutes, s.questions_answered, s.questions_correct, s.created_at
    from jsonb_to_recordset(v_plan -> 'study_sessions') as s(
      id uuid, subject_id uuid, topic_id uuid, cycle_item_id uuid, type text, studied_on date,
      duration_minutes smallint, questions_answered integer, questions_correct integer,
      created_at timestamptz);

    insert into public.topic_completions (id, user_id, plan_id, subject_id, topic_id, completed_on)
    select public.restored_id(v_seed, 'completion', c.id), v_user, v_id,
      public.restored_id(v_seed, 'subject', c.subject_id),
      public.restored_id(v_seed, 'topic', c.topic_id), c.completed_on
    from jsonb_to_recordset(v_plan -> 'topic_completions')
      as c(id uuid, subject_id uuid, topic_id uuid, completed_on date);

    insert into public.reviews (
      id, user_id, plan_id, subject_id, topic_id, completion_id, interval_days, due_on, status, session_id)
    select public.restored_id(v_seed, 'review', r.id), v_user, v_id,
      public.restored_id(v_seed, 'subject', r.subject_id),
      public.restored_id(v_seed, 'topic', r.topic_id),
      public.restored_id(v_seed, 'completion', r.completion_id),
      r.interval_days, r.due_on, r.status, public.restored_id(v_seed, 'session', r.session_id)
    from jsonb_to_recordset(v_plan -> 'reviews') as r(
      id uuid, subject_id uuid, topic_id uuid, completion_id uuid, interval_days smallint,
      due_on date, status text, session_id uuid);
  end loop;
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.consume_rate(text, integer), private.export_snapshot() to authenticated;
