-- Perfil do usuário com fuso horário e controle de versão (RNF06, RNF07)
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'America/Sao_Paulo',
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_user_profiles_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  new.version = old.version + 1;
  return new;
end;
$$;

drop trigger if exists set_user_profiles_updated_at on public.user_profiles;
create trigger set_user_profiles_updated_at
  before update on public.user_profiles
  for each row
  execute function public.handle_user_profiles_updated_at();

alter table public.user_profiles enable row level security;

create policy "Usuários leem apenas o próprio perfil"
  on public.user_profiles
  for select
  using (auth.uid() = user_id);

create policy "Usuários criam apenas o próprio perfil"
  on public.user_profiles
  for insert
  with check (auth.uid() = user_id);

create policy "Usuários atualizam apenas o próprio perfil"
  on public.user_profiles
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Usuários excluem apenas o próprio perfil"
  on public.user_profiles
  for delete
  using (auth.uid() = user_id);
