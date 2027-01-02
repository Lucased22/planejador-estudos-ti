-- Exportação e restauração dos dados (RF12, RN07, RN09, RN28, RNF07, RNF08)
-- Uma única consulta garante uma cópia consistente, sujeita à RLS.
create function public.export_user_data()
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

create function public.restored_id(p_seed text, p_kind text, p_id uuid)
returns uuid
language sql
immutable
strict
set search_path = ''
as $$
  select md5(p_seed || ':' || p_kind || ':' || p_id::text)::uuid;
$$;

revoke all on function public.restored_id(text, text, uuid) from public, anon, authenticated;

-- Só insere registros novos; qualquer erro desfaz a restauração inteira.
create function public.restore_user_data(p_restore_id uuid, p_plans jsonb)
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
  if exists (
    select 1 from public.study_plans p
    join jsonb_array_elements(p_plans) e
      on p.id = public.restored_id(v_base, 'plan', (e.value ->> 'id')::uuid)
    where p.user_id = v_user
  ) then
    return;
  end if;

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

revoke all on function public.export_user_data() from public, anon;
revoke all on function public.restore_user_data(uuid, jsonb) from public, anon;
grant execute on function public.export_user_data() to authenticated;
grant execute on function public.restore_user_data(uuid, jsonb) to authenticated;
