-- Additive SpaceTech helpers: module progress summary + pitch rollout flag.
-- Does not redefine public.central_poster and does not change live poster_private.
begin;

update central_poster_private.program_rollout
set modules = jsonb_set(coalesce(modules, '{}'::jsonb), '{pitch}', 'true'::jsonb, true)
where program = 'spacetech';

create or replace function central_poster_private.module_progress(p_state jsonb)
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'research', (p_state #> '{modules,research}') is not null,
    'prompt', (p_state #> '{modules,prompt}') is not null,
    'pitch', (p_state #> '{modules,pitch}') is not null,
    'presentation', (p_state #> '{modules,presentation}') is not null
  );
$$;

create or replace function public.central_poster_module_progress(p_poster_id uuid, p_program text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  poster central_poster_private.posters%rowtype;
  actor public.users;
  activity public.activities;
  session_ok boolean := false;
begin
  if coalesce(p_program, '') = '' or p_poster_id is null then
    return jsonb_build_object('error', 'invalid');
  end if;

  select * into poster
  from central_poster_private.posters
  where id = p_poster_id and program = p_program;
  if not found then
    return jsonb_build_object('error', 'denied');
  end if;

  select * into activity
  from public.activities a
  where a.row_id = poster.activity_id
    and central_poster_private.activity_in_scope(a, p_program);
  if not found then
    return jsonb_build_object('error', 'denied');
  end if;

  select exists (
    select 1
    from central_poster_private.sessions s
    where s.poster_id = poster.id
      and s.expires_at > now()
  ) into session_ok;

  select * into actor
  from public.users u
  where u.auth_user_id = auth.uid()
    and u.is_active is true;

  if found then
    if not central_poster_private.can_manage_activity(activity, actor) then
      return jsonb_build_object('error', 'denied');
    end if;
  elsif not session_ok then
    return jsonb_build_object('error', 'denied');
  end if;

  return jsonb_build_object(
    'id', poster.id,
    'modules', central_poster_private.module_progress(poster.state)
  );
end
$$;

revoke all on function public.central_poster_module_progress(uuid, text) from public;
grant execute on function public.central_poster_module_progress(uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
