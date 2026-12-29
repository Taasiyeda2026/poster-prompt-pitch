-- Run ONLY on a disposable SQL fixture after all migrations.
begin;

create function pg_temp.probe(p_user text, out code text, out locked boolean)
language plpgsql as $$
begin
  begin
    code := central_poster_private.ensure_instructor_code(p_user);
    select exists (select 1 from pg_locks l
      where l.pid = pg_backend_pid() and l.locktype = 'advisory') into locked;
    -- Release the probe's advisory locks; variables survive the rollback.
    raise exception using errcode = 'P0099';
  exception when sqlstate 'P0099' then null;
  end;
end $$;

do $$
declare
  fn constant regprocedure := 'central_poster_private.ensure_instructor_code(text)'::regprocedure;
  r record;
  v_code text;
  v_other text;
begin
  if has_function_privilege('anon', fn, 'EXECUTE') or has_function_privilege('authenticated', fn, 'EXECUTE') then
    raise exception 'ensure_instructor_code must stay private';
  end if;
  if not exists (select 1 from pg_proc where oid = fn and prosecdef
      and proconfig = array['search_path=pg_catalog'] and prorettype = 'text'::regtype) then
    raise exception 'ensure_instructor_code attributes changed';
  end if;
  if exists (select 1 from pg_proc where oid <> fn and prosrc like '%94217%') then
    raise exception 'Another function uses the instructor code lock';
  end if;

  select * into r from pg_temp.probe('  ');
  if r.code is not null or r.locked then raise exception 'Blank user must be ignored'; end if;

  -- A missing code is allocated under the lock.
  select * into r from pg_temp.probe('lock-probe');
  if r.code is null or not r.locked then raise exception 'Allocation must lock'; end if;
  select lpad(n::text, 4, '0') into v_code from generate_series(9999, 0, -1) n
   where not exists (select 1 from central_poster_private.instructor_codes c where c.code = lpad(n::text, 4, '0'))
   limit 1;
  insert into central_poster_private.instructor_codes(user_id, code) values ('lock-probe', v_code);

  if to_regclass('poster_private.instructor_codes') is null then
    select * into r from pg_temp.probe('lock-probe');
    if r.code is distinct from v_code or r.locked then
      raise exception 'Existing code must be returned without a lock';
    end if;
    create schema if not exists poster_private;
    create table poster_private.instructor_codes (
      user_id text primary key,
      code text not null unique check (code ~ '^[0-9]{4}$')
    );
  end if;

  delete from poster_private.instructor_codes where user_id = 'lock-probe';
  select * into r from pg_temp.probe('lock-probe');
  if r.code is distinct from v_code or not r.locked then
    raise exception 'Missing SpaceTech code must use the locked path';
  end if;

  select lpad(n::text, 4, '0') into v_other from generate_series(0, 9999) n
   where not exists (select 1 from central_poster_private.instructor_codes c where c.code = lpad(n::text, 4, '0'))
     and not exists (select 1 from central_poster_private.instructor_code_aliases a where a.code = lpad(n::text, 4, '0'))
     and not exists (select 1 from poster_private.instructor_codes s where s.code = lpad(n::text, 4, '0'))
   limit 1;
  insert into poster_private.instructor_codes(user_id, code) values ('lock-probe', v_other);
  select * into r from pg_temp.probe('lock-probe');
  if r.code is distinct from v_code or not r.locked then
    raise exception 'Mismatched SpaceTech code must use the locked path';
  end if;

  -- Check the repair itself, then roll back to release its lock.
  begin
    perform central_poster_private.ensure_instructor_code('lock-probe');
    if (select code from poster_private.instructor_codes where user_id = 'lock-probe') is distinct from v_code
       or not exists (select 1 from central_poster_private.instructor_code_aliases a
                      where a.code = v_other and a.user_id = 'lock-probe') then
      raise exception 'Locked path must repair and alias the SpaceTech code';
    end if;
    raise exception using errcode = 'P0099';
  exception when sqlstate 'P0099' then null;
  end;

  update poster_private.instructor_codes set code = v_code where user_id = 'lock-probe';
  select * into r from pg_temp.probe('lock-probe');
  if r.code is distinct from v_code or r.locked then
    raise exception 'Matching codes must be returned without a lock';
  end if;
end $$;
rollback;
