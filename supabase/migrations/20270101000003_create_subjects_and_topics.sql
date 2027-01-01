-- Disciplinas e Tópicos de um Plano (RF03, RN01, RNF07)
alter table public.study_plans add constraint study_plans_id_user_id_key unique (id, user_id);

create table public.subjects (
  id uuid primary key,
  user_id uuid not null default auth.uid(),
  plan_id uuid not null,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 200),
  weight smallint not null check (weight between 1 and 5),
  difficulty smallint not null check (difficulty between 1 and 3),
  is_active boolean not null default true,
  position bigint generated always as identity,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- A chave composta impede vincular dados ao Plano de outro usuário.
  foreign key (plan_id, user_id) references public.study_plans (id, user_id) on delete cascade
);

create unique index subjects_plan_name_key on public.subjects (plan_id, lower(name));
create index subjects_user_id_idx on public.subjects (user_id);

create table public.topics (
  id uuid primary key,
  user_id uuid not null default auth.uid(),
  subject_id uuid not null,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 200),
  status text not null default 'pending' check (status in ('pending', 'completed', 'dismissed')),
  position bigint generated always as identity,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete cascade
);

create index topics_subject_position_idx on public.topics (subject_id, position);
create index topics_user_id_idx on public.topics (user_id);

create function public.bump_row_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger subjects_before_update before update on public.subjects
  for each row execute function public.bump_row_version();
create trigger topics_before_update before update on public.topics
  for each row execute function public.bump_row_version();

alter table public.subjects enable row level security;
alter table public.topics enable row level security;

create policy "Usuários leem apenas as próprias disciplinas"
  on public.subjects for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Usuários criam disciplinas nos próprios planos"
  on public.subjects for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.study_plans p where p.id = plan_id and p.archived_at is null)
  );
create policy "Usuários atualizam disciplinas dos próprios planos"
  on public.subjects for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.study_plans p where p.id = plan_id and p.archived_at is null)
  )
  with check ((select auth.uid()) = user_id);

create policy "Usuários leem apenas os próprios tópicos"
  on public.topics for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Usuários criam tópicos nas próprias disciplinas"
  on public.topics for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.subjects s join public.study_plans p on p.id = s.plan_id
      where s.id = subject_id and p.archived_at is null
    )
  );
create policy "Usuários atualizam tópicos das próprias disciplinas"
  on public.topics for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.subjects s join public.study_plans p on p.id = s.plan_id
      where s.id = subject_id and p.archived_at is null
    )
  )
  with check ((select auth.uid()) = user_id);

revoke all on table public.subjects, public.topics from anon, authenticated;
grant select on table public.subjects, public.topics to authenticated;
grant insert (id, plan_id, name, weight, difficulty) on table public.subjects to authenticated;
grant update (name, weight, difficulty, is_active) on table public.subjects to authenticated;
grant insert (id, subject_id, name) on table public.topics to authenticated;
grant update (name, status) on table public.topics to authenticated;
grant select, insert, update, delete on table public.subjects, public.topics to service_role;
