-- Reordenação dos Blocos pendentes de uma Volta (RF06, RN04, RN07, RNF07)
alter table public.cycle_items
  drop constraint cycle_items_plan_id_round_number_position_key,
  add constraint cycle_items_plan_id_round_number_position_key
    unique (plan_id, round_number, position) deferrable initially immediate;

create function public.reorder_cycle_items(p_plan_id uuid, p_round_number integer, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_requested uuid[];
  v_versions integer[];
  v_current uuid[];
  v_current_versions integer[];
  v_slots integer[];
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

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Lista de blocos inválida.' using errcode = '22023';
  end if;

  select
    coalesce(array_agg((value ->> 'id')::uuid order by ordinality), '{}'),
    coalesce(array_agg((value ->> 'version')::integer order by ordinality), '{}')
  into v_requested, v_versions
  from jsonb_array_elements(p_items) with ordinality;

  perform 1 from public.cycle_items
  where plan_id = p_plan_id and round_number = p_round_number and status = 'pending'
  for update;

  select
    coalesce(array_agg(id order by position), '{}'),
    coalesce(array_agg(version order by position), '{}'),
    coalesce(array_agg(position order by position), '{}')
  into v_current, v_current_versions, v_slots
  from public.cycle_items
  where plan_id = p_plan_id and round_number = p_round_number and status = 'pending';

  -- Repetição de uma gravação cuja resposta se perdeu.
  if v_requested = v_current then
    return;
  end if;

  if cardinality(v_requested) <> cardinality(v_current) or exists (
    select * from unnest(v_current, v_current_versions)
    except
    select * from unnest(v_requested, v_versions)
  ) then
    raise exception 'O Ciclo mudou.' using errcode = 'PT409';
  end if;

  -- Os Blocos pendentes trocam entre si as posições que já ocupavam.
  update public.cycle_items c
  set position = n.slot
  from unnest(v_requested, v_slots) as n(id, slot)
  where c.id = n.id and c.position <> n.slot;
end;
$$;

revoke all on function public.reorder_cycle_items(uuid, integer, jsonb) from public, anon;
grant execute on function public.reorder_cycle_items(uuid, integer, jsonb) to authenticated;
