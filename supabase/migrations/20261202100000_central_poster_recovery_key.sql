begin;

-- Issue a recovery key only after the existing poster permission check succeeds.
create or replace function public.central_poster(p_action text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  result jsonb;
  recovery_key text;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>65536 then
    return jsonb_build_object('error','invalid');
  end if;
  if not exists (select 1 from central_poster_private.program_rollout r
     where r.program=p->>'program' and r.cloud_enabled is true and r.modules->>'poster'='true') then
    return jsonb_build_object('error','denied');
  end if;
  result := central_poster_private.central_poster(p_action,p);
  if p_action in ('create','resume','load') and result ? 'state' then
    select encode(sha256(convert_to('taasiyeda:poster-recovery:v1:' || x.id::text, 'UTF8') || x.ticket_hash), 'hex')
      into recovery_key
      from central_poster_private.posters x
      where x.id = (result->>'id')::uuid and x.program = p->>'program'
        and x.deleted_at is null and x.archived_at is null;
    if recovery_key is not null then
      result := result || jsonb_build_object('recoveryKey', recovery_key);
    end if;
  end if;
  return result;
end $$;

-- Use the server's existing legacy load contract before accessing legacy key material.
create function public.spacetech_poster_recovery(p jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  result jsonb;
  recovery_key text;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>2048
    or coalesce(p->>'id', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('error','invalid');
  end if;
  result := public.spacetech_poster('load', p);
  if not coalesce(result ? 'state', false) then return jsonb_build_object('error','denied'); end if;
  select encode(sha256(convert_to('taasiyeda:spacetech-recovery:v1:' || x.id::text, 'UTF8') || x.ticket_hash), 'hex')
    into recovery_key from poster_private.posters x
    where x.id = (result->>'id')::uuid and x.deleted_at is null and x.archived_at is null;
  if recovery_key is null then return jsonb_build_object('error','denied'); end if;
  return jsonb_build_object('recoveryKey', recovery_key);
end $$;
revoke all on function public.spacetech_poster_recovery(jsonb) from public, anon, authenticated;
grant execute on function public.spacetech_poster_recovery(jsonb) to anon, authenticated;

-- Both poster engines use the same token hash. Revocation is limited to the
-- presented token and poster, including when the central rollout is disabled.
create or replace function public.central_poster_end_session(program_slug text, poster_id uuid, session_token text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
  delete from central_poster_private.sessions s
  using central_poster_private.posters p
  where p.id = $2 and p.program = $1 and s.poster_id = p.id
    and s.token_hash = central_poster_private.token_hash($3);
  if $1 = 'spacetech' and to_regclass('poster_private.sessions') is not null then
    delete from poster_private.sessions s
    where s.poster_id = $2 and s.token_hash = central_poster_private.token_hash($3);
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
