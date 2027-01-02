-- Recálculo dos Blocos pendentes ao mudar uma Disciplina (RF10, RN07, RN12, RN25, RNF07)
create function public.recalculate_cycle(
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

revoke all on function public.recalculate_cycle(uuid, integer, uuid, text, integer, integer, boolean, jsonb, jsonb, jsonb)
  from public, anon;
grant execute on function public.recalculate_cycle(uuid, integer, uuid, text, integer, integer, boolean, jsonb, jsonb, jsonb)
  to authenticated;
