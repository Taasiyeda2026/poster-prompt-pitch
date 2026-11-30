-- Server-side rollout guard for the proposed central engine. Existing SpaceTech RPC is untouched.
begin;
alter function public.central_poster(text,jsonb) set schema central_poster_private;
alter function public.central_poster_school_logo(text,jsonb) set schema central_poster_private;
revoke all on function central_poster_private.central_poster(text,jsonb) from public, anon, authenticated;
revoke all on function central_poster_private.central_poster_school_logo(text,jsonb) from public, anon, authenticated;

create function public.central_poster(p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>65536 then
    return jsonb_build_object('error','invalid');
  end if;
  if not exists (select 1 from central_poster_private.program_rollout r
     where r.program=p->>'program' and r.cloud_enabled is true and r.modules->>'poster'='true') then
    return jsonb_build_object('error','denied');
  end if;
  return central_poster_private.central_poster(p_action,p);
end $$;
revoke all on function public.central_poster(text,jsonb) from public, anon, authenticated;
grant execute on function public.central_poster(text,jsonb) to anon, authenticated;

create function public.central_poster_school_logo(p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>2048 then
    return jsonb_build_object('error','invalid');
  end if;
  if not exists (select 1 from central_poster_private.program_rollout r
     where r.program=p->>'program' and r.cloud_enabled is true and r.modules->>'poster'='true') then
    return jsonb_build_object('error','denied');
  end if;
  return central_poster_private.central_poster_school_logo(p_action,p);
end $$;
revoke all on function public.central_poster_school_logo(text,jsonb) from public, anon, authenticated;
grant execute on function public.central_poster_school_logo(text,jsonb) to authenticated;
-- The earlier unused progress RPC checked only whether any active session existed.
-- Progress is already available through the authorized load/manage contract.
revoke all on function public.central_poster_module_progress(uuid,text) from public, anon, authenticated;
-- Keep session revocation callable even when a rollout is switched off.
notify pgrst,'reload schema';
commit;
