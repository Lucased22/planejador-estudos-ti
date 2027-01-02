-- Sessões de estudo e avanço do Ciclo (RF07, RF08, RN06, RN08, RN09, RN22, RNF07)
alter table public.topics add constraint topics_id_subject_id_key unique (id, subject_id);
alter table public.cycle_items add constraint cycle_items_id_plan_id_key unique (id, plan_id);

create table public.study_sessions (
  id uuid primary key,
  user_id uuid not null,
  plan_id uuid not null,
  subject_id uuid not null,
  topic_id uuid,
  cycle_item_id uuid,
  type text not null check (type in ('theory', 'questions', 'review', 'mock_exam')),
  studied_on date not null,
  duration_minutes smallint not null check (duration_minutes between 1 and 1440),
  questions_answered integer check (questions_answered between 1 and 10000),
  questions_correct integer,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now(),
  constraint study_sessions_questions_check check (
    (questions_answered is null and questions_correct is null)
    or (
      questions_answered is not null and questions_correct is not null
      and questions_correct between 0 and questions_answered
    )
  ),
  foreign key (plan_id, user_id) references public.study_plans (id, user_id) on delete cascade,
  foreign key (subject_id, plan_id) references public.subjects (id, plan_id) on delete cascade,
  foreign key (topic_id, subject_id) references public.topics (id, subject_id)
    on delete set null (topic_id),
  foreign key (cycle_item_id, plan_id) references public.cycle_items (id, plan_id)
    on delete set null (cycle_item_id)
);

create index study_sessions_plan_idx on public.study_sessions (plan_id, studied_on desc, created_at desc);
create index study_sessions_user_id_idx on public.study_sessions (user_id);
create index study_sessions_subject_id_idx on public.study_sessions (subject_id);
create index study_sessions_topic_id_idx on public.study_sessions (topic_id);
create index study_sessions_cycle_item_id_idx on public.study_sessions (cycle_item_id);
create trigger study_sessions_before_update before update on public.study_sessions
  for each row execute function public.bump_row_version();

alter table public.study_sessions enable row level security;
create policy "Usuários leem apenas as próprias sessões"
  on public.study_sessions for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.study_sessions from anon, authenticated;
grant select on table public.study_sessions to authenticated;
grant select, insert, update, delete on table public.study_sessions to service_role;

-- Grava a Sessão e atualiza o Bloco vinculado na mesma transação.
create function public.record_study_session(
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
begin
  if v_user is null then
    raise exception 'Sessão não encontrada.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('cycle:' || p_plan_id::text, 0));

  if exists (select 1 from public.study_sessions where id = p_id and user_id = v_user) then
    return;
  end if;

  if not exists (
    select 1 from public.study_plans
    where id = p_plan_id and user_id = v_user and archived_at is null
  ) then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;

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

revoke all on function public.record_study_session(
  uuid, uuid, uuid, uuid, text, date, integer, integer, integer, uuid, integer, boolean
) from public, anon;
grant execute on function public.record_study_session(
  uuid, uuid, uuid, uuid, text, date, integer, integer, integer, uuid, integer, boolean
) to authenticated;
