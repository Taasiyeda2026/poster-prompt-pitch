-- Managers who teach a course retain their manager role and can create groups only
-- for directly assigned, already authorized activities. Preserve existing scope checks.
do $patch$
declare
  target record;
  source text;
  updated text;
  scope_schema text;
  scope_call text;
  old_role constant text := 'if actor.role::text = ''instructor'' then';
  old_ticket constant text := 'and u.role::text = ''instructor''';
  own_check text;
  count_patched integer := 0;
begin
  for target in
    select p.oid,n.nspname,p.proname
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in ('central_poster_private','poster_private','poster_sandbox_private','public')
        and p.prokind='f' and p.prosrc like '%staff := actor.user_id is not null%'
        and p.prosrc like '%if actor.role::text = ''instructor'' then%'
        and p.prosrc like '%instructor_code := central_poster_private.ensure_instructor_code%'
  loop
    source := pg_get_functiondef(target.oid);
    scope_schema := case when source like '%central_poster_private.activity_program(a, entry_programs)%'
      then 'central_poster_private' else 'poster_private' end;
    scope_call := case when scope_schema='central_poster_private'
      then 'central_poster_private.activity_in_scope(a, p->>''program'')'
      else 'poster_private.activity_in_scope(a)' end;
    if array_length(string_to_array(source,old_role),1)<>2
      or array_length(string_to_array(source,old_ticket),1)<>2
      or array_length(string_to_array(source,'scoped.info || jsonb_build_object(''posters'','),1)<>2
      or array_length(string_to_array(source,scope_schema||'.activity_member(a, instructor.emp_id::text)'),1)<>3
    then raise exception 'Unexpected poster implementation: %',target.proname; end if;
    updated := replace(source,old_role,
      'if actor.role::text = ''instructor'' or (actor.role::text = ''activities_manager'' and exists (
        select 1 from public.activities a where '||scope_call||
        ' and '||scope_schema||'.activity_member(a, actor.emp_id::text)
          and '||scope_schema||'.can_manage_activity(a, actor))) then');
    updated := replace(updated,old_ticket,'and u.role::text in (''instructor'', ''activities_manager'')');
    own_check := scope_schema||'.activity_member(a, instructor.emp_id::text)';
    updated := replace(updated,own_check, own_check||
      ' and (instructor.role::text = ''instructor'' or '||scope_schema||'.can_manage_activity(a, instructor))');
    updated := replace(updated,'scoped.info || jsonb_build_object(''posters'',',
      'scoped.info || jsonb_build_object(''canCreateGroup'', instructor_code is not null and exists (
        select 1 from public.activities own where own.row_id=scoped.id and '||scope_schema||
        '.activity_member(own, actor.emp_id::text)), ''posters'',');
    execute updated;
    count_patched := count_patched + 1;
  end loop;
  if count_patched=0 then raise exception 'No poster implementation patched'; end if;
  source := pg_get_functiondef('central_poster_private.resolve_instructor_by_code(text)'::regprocedure);
  if array_length(string_to_array(source,old_ticket),1)<>2
    then raise exception 'Unexpected instructor code resolver'; end if;
  execute replace(source,old_ticket,'and u.role::text in (''instructor'', ''activities_manager'')');
end
$patch$;
