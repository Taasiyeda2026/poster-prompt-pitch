-- Only discard the payload after the existing authorization path runs. The
-- underlying load still handles staff, group sessions, sandbox and revocation.
create function public.central_poster_check_access(p jsonb)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
  loaded jsonb;
begin
  loaded := public.central_poster('load', p);
  if loaded->>'error' is not null then
    return jsonb_build_object('error', loaded->>'error');
  end if;
  if loaded->>'id' is null or loaded->>'id' is distinct from p->>'id' then
    return jsonb_build_object('error', 'denied');
  end if;
  return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.central_poster_check_access(jsonb) from public;
grant execute on function public.central_poster_check_access(jsonb) to anon, authenticated;
