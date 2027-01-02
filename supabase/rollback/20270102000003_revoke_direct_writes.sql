-- Desfaz 20270102000003_revoke_direct_writes.sql e devolve as escritas diretas.
grant insert, update, delete on table public.user_profiles to authenticated;
grant update (name, exam_date) on table public.study_plans to authenticated;
grant insert (id, plan_id, name, weight, difficulty) on table public.subjects to authenticated;
grant update (name, weight, difficulty, is_active) on table public.subjects to authenticated;
grant insert (id, subject_id, name) on table public.topics to authenticated;
grant update (name) on table public.topics to authenticated;
grant insert (plan_id, minutes, block_minutes, review_minutes) on table public.weekly_availability to authenticated;
grant update (minutes, block_minutes, review_minutes) on table public.weekly_availability to authenticated;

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
