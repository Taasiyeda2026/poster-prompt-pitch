do $migration$
declare
  target regprocedure;
  definition text;
  patched text;
begin
  foreach target in array array[
    'poster_sandbox_private.biomimicry_project_module_before_sandbox(text,jsonb)'::regprocedure,
    'poster_sandbox_private.handle_biomimicry_module(text,jsonb)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    patched := replace(replace(definition, '(''overview'',''usage'',''inspiration'')', '(''overview'',''usage'',''inspiration'',''organism'')'), '(''overview'', ''usage'', ''inspiration'')', '(''overview'', ''usage'', ''inspiration'', ''organism'')');
    if patched = definition then
      if position('''organism''' in definition) = 0 then raise exception 'Expected image slot validation not found for %', target; end if;
    else
      execute patched;
    end if;
  end loop;
end
$migration$;
notify pgrst, 'reload schema';