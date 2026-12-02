-- Enrich only activity rows already returned by the existing staff-only management scopes.
create or replace function central_poster_private.management_activity_metadata(a public.activities)
returns jsonb language sql stable set search_path = pg_catalog as $$
  select jsonb_build_object(
    'authority', to_jsonb(a)->>'authority',
    'schoolId', a.school_id::text,
    'instructors', concat_ws(' · ',nullif(btrim(to_jsonb(a)->>'instructor_name'),''),
      nullif(btrim(to_jsonb(a)->>'instructor_name_2'),'')),
    'hasInstructor', a.emp_id is not null or nullif(btrim(a.emp_id_2),'') is not null
  )
$$;
revoke all on function central_poster_private.management_activity_metadata(public.activities) from public,anon,authenticated;

do $migration$
declare
  definition text;
  legacy regprocedure := to_regprocedure('public.spacetech_poster(text,jsonb)');
  old_fields constant text := $old$jsonb_build_object(
        'instructors',concat_ws(' · ',nullif(to_jsonb(a)->>'instructor_name',''),
          nullif(to_jsonb(a)->>'instructor_name_2','')))$old$;
  old_legacy constant text := 'poster_private.activity_info(a) as info';
begin
  definition := pg_get_functiondef('public.central_poster(text,jsonb)'::regprocedure);
  if strpos(definition,old_fields)=0 then raise exception 'Unexpected central poster manage definition'; end if;
  execute replace(definition,old_fields,'central_poster_private.management_activity_metadata(a)');
  if legacy is not null then
    definition := pg_get_functiondef(legacy);
    if strpos(definition,old_legacy)=0 then raise exception 'Unexpected SpaceTech manage definition'; end if;
    execute replace(definition,old_legacy,
      '(poster_private.activity_info(a) || central_poster_private.management_activity_metadata(a)) as info');
  end if;
end;
$migration$;
