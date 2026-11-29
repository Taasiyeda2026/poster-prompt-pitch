-- Authorized read-only connection only. Metadata and aggregated counts, no personal rows.
begin transaction read only;
set local statement_timeout = '10s';
select table_schema, table_name, column_name, data_type, is_nullable
from information_schema.columns
where (table_schema = 'public' and table_name in
  ('users','current_app_user','activities','schools','contacts_instructors'))
  or table_schema in ('poster_private','central_poster_private')
order by table_schema, table_name, ordinal_position;

select n.nspname as schema, p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on p.pronamespace=n.oid
where n.nspname in ('poster_private','central_poster_private')
  or (n.nspname='public' and p.proname in ('get_current_app_user','spacetech_poster',
    'spacetech_school_logo','central_poster','central_poster_school_logo','central_poster_end_session'))
order by 1,2,3;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check from pg_policies
where schemaname in ('poster_private','central_poster_private') or
  (schemaname='storage' and tablename='objects') or
  (schemaname='public' and tablename in ('users','activities','schools','contacts_instructors'))
order by 1,2,3;
select id, public, file_size_limit, allowed_mime_types from storage.buckets
where id in ('spacetech-posters','premium-posters','central-posters');
select gefen_number, activity_season, count(*) as activities, count(school_id) as with_school,
  count(*) filter(where emp_id is not null or nullif(btrim(emp_id_2),'') is not null) as assigned
from public.activities where gefen_number in ('57651','960','52279') group by 1,2 order by 1,2;
select role, is_active, count(*) from public.users where role in ('admin','instructor','activities_manager')
   or lower(btrim(permissions->>'manage_all_posters')) in ('yes','true','1') group by 1,2 order by 1,2;
select version from supabase_migrations.schema_migrations
where version >= '20261125' and version <= '20261129' order by version;
rollback;
-- Edge deployment versions and gateway JWT settings require an authorized metadata export.
