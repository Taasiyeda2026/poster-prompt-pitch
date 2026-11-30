-- Run ONLY on a fresh disposable SQL fixture after all proposed migrations.
begin;
set local role anon;
do $$ begin
  if public.central_poster('manage','{"program":"premium"}')->>'error' is distinct from 'denied' then
    raise exception 'Disabled premium RPC must fail closed';
  end if;
  if public.central_poster('resume','{"program":"portzot-derech"}')->>'error' is distinct from 'denied' then
    raise exception 'Disabled program must not reach legacy code lookup';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='central_poster_private' and p.proname='central_poster' and has_function_privilege(current_user,p.oid,'EXECUTE')) then
    raise exception 'Private implementation unexpectedly callable';
  end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
  if public.central_poster_school_logo('list','{"program":"premium"}')->>'error' is distinct from 'denied' then
    raise exception 'Disabled premium logo RPC must fail closed';
  end if;
  if has_function_privilege(current_user,'public.central_poster_module_progress(uuid,text)','EXECUTE') then
    raise exception 'Unscoped progress RPC must not be callable';
  end if;
end $$;
reset role;
rollback;
