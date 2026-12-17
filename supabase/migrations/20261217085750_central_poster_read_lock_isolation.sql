-- Keep the authorized load path and move merge locking to the two writers.
-- Replace only the reviewed fragments, preserving OIDs, grants and search paths.
do $migration$
declare
  patch record;
  definition text;
begin
  for patch in select * from (values
    ('central_poster_private.central_poster_before_biomimicry(text,jsonb)'::regprocedure,
$before$  select x.* into poster from central_poster_private.posters x where x.id = (p->>'id')::uuid and x.program = p->>'program' for update;$before$,
$after$  if p_action = 'load' then
    -- Readers see the last committed version. Both module merge paths lock first.
    select x.* into poster from central_poster_private.posters x
     where x.id = (p->>'id')::uuid and x.program = p->>'program';
  else
    select x.* into poster from central_poster_private.posters x
     where x.id = (p->>'id')::uuid and x.program = p->>'program' for update;
  end if;$after$),
    ('central_poster_private.central_poster_with_module_protection(text,jsonb)'::regprocedure,
$before$  loaded := central_poster_private.central_poster_before_biomimicry('load', p-'state');$before$,
$after$  -- Serialize the merge before reading either values or modules.
  begin
    perform 1 from central_poster_private.posters x
     where x.id = (p->>'id')::uuid and x.program = 'biomimicry-elementary' for update;
    if not found then return jsonb_build_object('error', 'denied'); end if;
  exception when invalid_text_representation then
    return jsonb_build_object('error', 'invalid');
  end;

  loaded := central_poster_private.central_poster_before_biomimicry(
    'load', p-'state');$after$),
    ('central_poster_private.biomimicry_project_module_base(text,jsonb)'::regprocedure,
$before$  -- Authorize using the live poster contract, which takes a row lock before
  -- returning state and checks activity scope, staff identity and expiry.$before$,
$after$  -- A module save replaces the entire module bag. Lock before the authorized
  -- load so concurrent edits to sibling modules and revisions survive.
  if p_action = 'save' then
    perform 1 from central_poster_private.posters x
     where x.id = (p->>'id')::uuid and x.program = 'biomimicry-elementary' for update;
    if not found then return jsonb_build_object('error', 'denied'); end if;
  end if;$after$)
  ) as changes(target, original, replacement)
  loop
    definition := pg_get_functiondef(patch.target);
    if cardinality(string_to_array(definition, patch.replacement)) = 2
       and strpos(definition, patch.original) = 0 then
      continue;
    end if;
    if cardinality(string_to_array(definition, patch.original)) <> 2
       or strpos(definition, patch.replacement) <> 0 then
      raise exception 'Unexpected lock definition in %', patch.target;
    end if;
    execute replace(definition, patch.original, patch.replacement);
  end loop;
end
$migration$;
