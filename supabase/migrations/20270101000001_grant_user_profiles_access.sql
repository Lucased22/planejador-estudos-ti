-- Projetos Supabase novos não expõem tabelas automaticamente à Data API (RNF07).
-- Os mesmos privilégios valem no ambiente local e no hospedado; a RLS continua filtrando as linhas.
revoke all on table public.user_profiles from anon, authenticated;
grant select, insert, update, delete on table public.user_profiles to authenticated, service_role;

grant execute on function public.is_valid_timezone(text) to authenticated, service_role;
