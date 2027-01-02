-- Conclusões de tópico e Revisões (RF09, RN05, RN24, RNF07)
create table public.review_settings (
  plan_id uuid primary key,
  user_id uuid not null,
  intervals smallint[] not null check (
    cardinality(intervals) between 1 and 10 and 1 <= all (intervals) and 365 >= all (intervals)
  ),
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now(),
  foreign key (plan_id, user_id) references public.study_plans (id, user_id) on delete cascade
);
create index review_settings_user_id_idx on public.review_settings (user_id);
create trigger review_settings_before_update before update on public.review_settings
  for each row execute function public.bump_row_version();

create table public.topic_completions (
  id uuid primary key,
  user_id uuid not null,
  plan_id uuid not null,
  subject_id uuid not null,
  topic_id uuid not null,
  completed_on date not null,
  created_at timestamptz not null default now(),
  unique (id, topic_id),
  foreign key (plan_id, user_id) references public.study_plans (id, user_id) on delete cascade,
  foreign key (subject_id, plan_id) references public.subjects (id, plan_id) on delete cascade,
  foreign key (topic_id, subject_id) references public.topics (id, subject_id) on delete cascade
);
create index topic_completions_user_id_idx on public.topic_completions (user_id);
create index topic_completions_plan_id_idx on public.topic_completions (plan_id);
create index topic_completions_subject_id_idx on public.topic_completions (subject_id);
create index topic_completions_topic_id_idx on public.topic_completions (topic_id);

create table public.reviews (
  id uuid primary key,
  user_id uuid not null,
  plan_id uuid not null,
  subject_id uuid not null,
  topic_id uuid not null,
  completion_id uuid not null,
  interval_days smallint not null check (interval_days between 1 and 365),
  due_on date not null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'dismissed')),
  session_id uuid references public.study_sessions (id) on delete set null,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, interval_days, completion_id),
  foreign key (plan_id, user_id) references public.study_plans (id, user_id) on delete cascade,
  foreign key (subject_id, plan_id) references public.subjects (id, plan_id) on delete cascade,
  foreign key (topic_id, subject_id) references public.topics (id, subject_id) on delete cascade,
  foreign key (completion_id, topic_id) references public.topic_completions (id, topic_id)
    on delete cascade
);
create index reviews_pending_idx on public.reviews (plan_id, due_on) where status = 'pending';
create index reviews_plan_id_idx on public.reviews (plan_id);
create index reviews_user_id_idx on public.reviews (user_id);
create index reviews_subject_id_idx on public.reviews (subject_id);
create index reviews_completion_id_idx on public.reviews (completion_id);
create index reviews_session_id_idx on public.reviews (session_id);
create trigger reviews_before_update before update on public.reviews
  for each row execute function public.bump_row_version();

alter table public.review_settings enable row level security;
alter table public.topic_completions enable row level security;
alter table public.reviews enable row level security;
create policy "Usuários leem apenas os próprios intervalos"
  on public.review_settings for select to authenticated using ((select auth.uid()) = user_id);
create policy "Usuários leem apenas as próprias conclusões"
  on public.topic_completions for select to authenticated using ((select auth.uid()) = user_id);
create policy "Usuários leem apenas as próprias revisões"
  on public.reviews for select to authenticated using ((select auth.uid()) = user_id);

revoke all on table public.review_settings, public.topic_completions, public.reviews
  from anon, authenticated;
grant select on table public.review_settings, public.topic_completions, public.reviews
  to authenticated;
grant select, insert, update, delete
  on table public.review_settings, public.topic_completions, public.reviews to service_role;

-- O estado do Tópico passa a mudar só pelas funções abaixo.
revoke update (status) on table public.topics from authenticated;

create function public.lock_own_topic(p_topic_id uuid)
returns public.topics
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic public.topics;
begin
  select t.* into v_topic
  from public.topics t
  join public.subjects s on s.id = t.subject_id
  join public.study_plans p on p.id = s.plan_id
  where t.id = p_topic_id and t.user_id = auth.uid() and p.archived_at is null
  for update of t;
  if not found then
    raise exception 'Tópico não encontrado.' using errcode = 'P0002';
  end if;
  return v_topic;
end;
$$;
revoke all on function public.lock_own_topic(uuid) from public, anon, authenticated;

create function public.complete_topic(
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
begin
  if exists (
    select 1 from public.topic_completions c
    where c.id = p_completion_id and c.topic_id = p_topic_id
  ) then
    return;
  end if;
  if v_topic.version is distinct from p_version or v_topic.status <> 'pending' then
    raise exception 'O Tópico mudou.' using errcode = 'PT409';
  end if;
  if jsonb_typeof(p_reviews) is distinct from 'array' or jsonb_array_length(p_reviews) not between 1 and 10 then
    raise exception 'Lista de revisões inválida.' using errcode = '22023';
  end if;

  select s.plan_id into v_plan from public.subjects s where s.id = v_topic.subject_id;
  update public.topics set status = 'completed' where id = p_topic_id;
  insert into public.topic_completions (id, user_id, plan_id, subject_id, topic_id, completed_on)
  values (p_completion_id, v_topic.user_id, v_plan, v_topic.subject_id, p_topic_id, p_completed_on);
  insert into public.reviews (id, user_id, plan_id, subject_id, topic_id, completion_id, interval_days, due_on)
  select r.id, v_topic.user_id, v_plan, v_topic.subject_id, p_topic_id, p_completion_id,
    r.interval_days, r.due_on
  from jsonb_to_recordset(p_reviews) as r(id uuid, interval_days smallint, due_on date);
end;
$$;

create function public.set_topic_status(p_topic_id uuid, p_version integer, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic public.topics := public.lock_own_topic(p_topic_id);
begin
  if p_status is null or p_status not in ('pending', 'dismissed') then
    raise exception 'Estado inválido.' using errcode = '22023';
  end if;
  if v_topic.version is distinct from p_version then
    if v_topic.status = p_status then
      return;
    end if;
    raise exception 'O Tópico mudou.' using errcode = 'PT409';
  end if;
  if (v_topic.status = 'pending') = (p_status = 'pending') then
    raise exception 'Mudança de estado inválida.' using errcode = '22023';
  end if;

  update public.topics set status = p_status where id = p_topic_id;
  if v_topic.status = 'completed' then
    update public.reviews set status = 'dismissed'
    where topic_id = p_topic_id and status = 'pending';
  end if;
end;
$$;

create function public.lock_own_review(p_id uuid)
returns public.reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_review public.reviews;
begin
  select r.* into v_review
  from public.reviews r
  join public.study_plans p on p.id = r.plan_id
  where r.id = p_id and r.user_id = auth.uid() and p.archived_at is null
  for update of r;
  if not found then
    raise exception 'Revisão não encontrada.' using errcode = 'P0002';
  end if;
  return v_review;
end;
$$;
revoke all on function public.lock_own_review(uuid) from public, anon, authenticated;

-- Com data, adia; sem data, dispensa.
create function public.update_review(p_id uuid, p_version integer, p_due_on date)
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
    update public.reviews set due_on = p_due_on where id = p_id;
  end if;
end;
$$;

create function public.complete_review(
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

create function public.save_review_settings(p_plan_id uuid, p_intervals smallint[], p_version integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_current public.review_settings;
begin
  perform 1 from public.study_plans p
  where p.id = p_plan_id and p.user_id = v_user and p.archived_at is null
  for update;
  if not found then
    raise exception 'Plano não encontrado.' using errcode = 'P0002';
  end if;
  if (select count(distinct i) from unnest(p_intervals) i) <> cardinality(p_intervals) then
    raise exception 'Intervalos inválidos.' using errcode = '22023';
  end if;

  select * into v_current from public.review_settings r where r.plan_id = p_plan_id;
  if not found then
    insert into public.review_settings (plan_id, user_id, intervals)
    values (p_plan_id, v_user, p_intervals);
  elsif v_current.intervals = p_intervals then
    return;
  elsif v_current.version is distinct from p_version then
    raise exception 'Os intervalos mudaram.' using errcode = 'PT409';
  else
    update public.review_settings set intervals = p_intervals where plan_id = p_plan_id;
  end if;
end;
$$;

revoke all on function public.complete_topic(uuid, uuid, integer, date, jsonb) from public, anon;
revoke all on function public.set_topic_status(uuid, integer, text) from public, anon;
revoke all on function public.update_review(uuid, integer, date) from public, anon;
revoke all on function public.complete_review(uuid, integer, uuid, uuid, date, integer, integer, integer) from public, anon;
revoke all on function public.save_review_settings(uuid, smallint[], integer) from public, anon;
grant execute on function public.complete_topic(uuid, uuid, integer, date, jsonb) to authenticated;
grant execute on function public.set_topic_status(uuid, integer, text) to authenticated;
grant execute on function public.update_review(uuid, integer, date) to authenticated;
grant execute on function public.complete_review(uuid, integer, uuid, uuid, date, integer, integer, integer) to authenticated;
grant execute on function public.save_review_settings(uuid, smallint[], integer) to authenticated;
