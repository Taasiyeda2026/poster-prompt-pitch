-- The editor, recovery and shared-logo lookups call load. They need a
-- consistent committed snapshot without serializing against poster saves.
-- Leave all mutation locking, scope checks and revision rules intact.
do $migration$
declare
  fn regprocedure := to_regprocedure('public.spacetech_poster(text,jsonb)');
  definition text;
  old_query constant text := $before$select x.* into poster from poster_private.posters x where x.id = (p->>'id')::uuid for update;$before$;
  new_query constant text := $after$if p_action = 'load' then
    select x.* into poster from poster_private.posters x where x.id = (p->>'id')::uuid;
  else
    select x.* into poster from poster_private.posters x where x.id = (p->>'id')::uuid for update;
  end if;$after$;
begin
  -- The central-only staging fixture does not install the legacy RPC.
  if fn is null then return; end if;
  definition := pg_get_functiondef(fn);
  if strpos(definition,new_query)>0 then return; end if;
  if strpos(definition,old_query)=0 then raise exception 'Unexpected spacetech_poster definition'; end if;
  execute replace(definition,old_query,new_query);
end;
$migration$;
