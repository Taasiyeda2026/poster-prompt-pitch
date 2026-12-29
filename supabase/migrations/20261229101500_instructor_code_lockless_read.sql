-- Return an established instructor code without taking the per-user advisory
-- lock. Missing or out-of-sync codes still use the unchanged locked path, which
-- re-reads after acquiring the lock. Patching the reviewed fragment keeps the
-- function OID, signature, grants and search path.
do $migration$
declare
  target constant regprocedure := 'central_poster_private.ensure_instructor_code(text)'::regprocedure;
  lock_line constant text := $lock$  perform pg_advisory_xact_lock(hashtextextended(p_user_id, 94217));
$lock$;
  fast_path constant text := $fast$  -- Established codes need no lock: callers only read the code afterwards or
  -- rely on their own ticket and rate-limit locks.
  select c.code into v_code
  from central_poster_private.instructor_codes c
  where c.user_id = p_user_id;

  if v_code is not null then
    if not v_has_sp then
      return v_code;
    end if;
    execute 'select code from poster_private.instructor_codes where user_id = $1'
      into v_sp_code using p_user_id;
    if v_sp_code = v_code then
      return v_code;
    end if;
    v_code := null;
    v_sp_code := null;
  end if;

$fast$;
  definition text := pg_get_functiondef(target);
begin
  if cardinality(string_to_array(definition, fast_path || lock_line)) = 2 then
    return;
  end if;
  if cardinality(string_to_array(definition, lock_line)) <> 2
     or strpos(definition, fast_path) <> 0 then
    raise exception 'Unexpected lock definition in %', target;
  end if;
  execute replace(definition, lock_line, fast_path || lock_line);
end
$migration$;
