-- Keep manager identity, duplicate-name protection and all other role checks.
-- SpaceTech also has a legacy implementation on installations that host it.
do $patch$
declare
  target regprocedure;
  source text;
  membership text;
  old_check constant text := $old$and exists (
        select 1 from public.contacts_instructors ci$old$;
  end_check constant text := $end$      ), false)$end$;
begin
  foreach target in array array[
    'central_poster_private.can_manage_activity(public.activities,public.users)'::regprocedure,
    to_regprocedure('poster_private.can_manage_activity(public.activities,public.users)')
  ] loop
    continue when target is null;
    source := pg_get_functiondef(target);
    select format('%I.activity_member(p_activity, p_actor.emp_id::text)', pronamespace::regnamespace::text)
      into membership from pg_proc where oid = target;
    continue when strpos(source, 'and (' || membership || ' or exists (') > 0;
    if array_length(string_to_array(source, old_check), 1) <> 2
       or array_length(string_to_array(source, end_check), 1) <> 2
       or strpos(source, old_check) >= strpos(source, end_check) then
      raise exception 'Unexpected manager check in %', target;
    end if;
    execute replace(replace(source, old_check,
      'and (' || membership || ' or exists (
        select 1 from public.contacts_instructors ci'), end_check, '      )), false)');
  end loop;
end
$patch$;
