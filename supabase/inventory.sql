-- Inventário somente leitura de privilégios do schema public. Não lê dados de usuários.
select 'table' as kind, c.relname::text as name,
  concat_ws(' ',
    'rls=' || c.relrowsecurity,
    'anon=' || coalesce((select string_agg(p, ',') from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p where has_table_privilege('anon', c.oid, p) or (p in ('SELECT','INSERT','UPDATE') and has_any_column_privilege('anon', c.oid, p))), '-'),
    'auth=' || coalesce((select string_agg(p, ',') from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p where has_table_privilege('authenticated', c.oid, p) or (p in ('SELECT','INSERT','UPDATE') and has_any_column_privilege('authenticated', c.oid, p))), '-'),
    'policies=' || (select count(*) from pg_policy where polrelid = c.oid)
  ) as detail
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
union all
select 'function', f.oid::regprocedure::text,
  concat_ws(' ',
    'definer=' || f.prosecdef,
    'config=' || coalesce(array_to_string(f.proconfig, ','), '-'),
    'anon=' || has_function_privilege('anon', f.oid, 'EXECUTE'),
    'auth=' || has_function_privilege('authenticated', f.oid, 'EXECUTE'),
    'returns=' || f.prorettype::regtype::text
  )
from pg_proc f
where f.pronamespace = 'public'::regnamespace
union all
select 'default', pg_get_userbyid(d.defaclrole)::text || ':' || d.defaclobjtype::text, d.defaclacl::text
from pg_default_acl d
where d.defaclnamespace = 'public'::regnamespace
order by 1, 2;
