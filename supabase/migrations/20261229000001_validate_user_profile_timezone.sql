-- Rejeita fusos inválidos no perfil, no mesmo critério IANA da aplicação (RNF06, RNF07)
create or replace function public.is_valid_timezone(tz text)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from pg_timezone_names
    where name = tz
  );
$$;

create or replace function public.handle_user_profiles_timezone()
returns trigger
language plpgsql
as $$
begin
  if new.timezone is null
     or btrim(new.timezone) = ''
     or not public.is_valid_timezone(new.timezone) then
    raise exception 'Fuso horário inválido.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_user_profiles_timezone on public.user_profiles;
create trigger validate_user_profiles_timezone
  before insert or update on public.user_profiles
  for each row
  execute function public.handle_user_profiles_timezone();
