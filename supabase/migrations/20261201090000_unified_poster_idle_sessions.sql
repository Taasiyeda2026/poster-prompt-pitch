-- Adds idle enforcement around the existing Supabase-authenticated RPCs.
-- No identity provider, password store or replacement database is introduced.
begin;
create schema if not exists poster_session_private;
revoke all on schema poster_session_private from public, anon, authenticated;
create table poster_session_private.staff_idle (
  session_id uuid primary key,
  user_id uuid not null,
  expires_at timestamptz not null,
  revoked boolean not null default false
);
alter table poster_session_private.staff_idle enable row level security;
revoke all on poster_session_private.staff_idle from public, anon, authenticated;

create function poster_session_private.staff_deadline(p_touch boolean default false, p_exit boolean default false)
returns timestamptz language plpgsql security definer set search_path = pg_catalog as $$
declare
  claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
  sid uuid;
  actor uuid := auth.uid();
  issued timestamptz;
  deadline timestamptz;
begin
  if actor is null then return null; end if;
  sid := (claims->>'session_id')::uuid;
  issued := to_timestamp((claims->>'iat')::double precision);
  if sid is null or issued is null or issued > clock_timestamp() + interval '1 minute' then return null; end if;
  -- A signed-out/deleted Supabase Auth session must not remain usable with an
  -- otherwise unexpired JWT. This table belongs to the existing Auth service.
  if not exists (select 1 from auth.sessions s where s.id = sid and s.user_id = actor) then return null; end if;
  if (select count(*) from public.users u where u.auth_user_id = actor) <> 1
     or not exists (select 1 from public.users u where u.auth_user_id = actor and u.is_active is true) then
    return null;
  end if;
  insert into poster_session_private.staff_idle(session_id,user_id,expires_at)
    select sid, actor, clock_timestamp() + interval '90 minutes'
    where issued > clock_timestamp() - interval '90 minutes'
    on conflict do nothing;
  select s.expires_at into deadline from poster_session_private.staff_idle s
    where s.session_id = sid and s.user_id = actor and not s.revoked
    for update;
  if deadline is null or deadline <= clock_timestamp() then return null; end if;
  if p_exit then
    update poster_session_private.staff_idle set revoked = true where session_id = sid;
    return null;
  end if;
  if p_touch then
    deadline := clock_timestamp() + interval '90 minutes';
    update poster_session_private.staff_idle set expires_at = deadline where session_id = sid;
  end if;
  return deadline;
exception when invalid_text_representation or numeric_value_out_of_range then
  return null;
end $$;
revoke all on function poster_session_private.staff_deadline(boolean,boolean) from public,anon,authenticated;

create function poster_session_private.dispatch(rpc_name text, kind text, action text, payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  deadline timestamptz;
  result jsonb;
  engine_action text := action;
  actor uuid := auth.uid();
  target_schema text;
  session_hash bytea;
begin
  if rpc_name not in ('central_poster','spacetech_poster','central_poster_school_logo',
                      'spacetech_school_logo','poster_activity_archive')
     or kind not in ('central','spacetech','staff')
     or jsonb_typeof(payload) is distinct from 'object'
     or octet_length(payload::text) > 65536 then
    return jsonb_build_object('error','invalid');
  end if;
  if actor is not null then
    if (select count(*) from public.users u where u.auth_user_id=actor) <> 1
       or not exists (select 1 from public.users u where u.auth_user_id=actor and u.is_active is true) then
      return jsonb_build_object('error','denied');
    end if;
    deadline := poster_session_private.staff_deadline(false,false);
    if deadline is null then return jsonb_build_object('error','session_expired'); end if;
  elsif kind = 'staff' then
    return jsonb_build_object('error','denied');
  end if;
  if action = 'session_end' and actor is not null then
    perform poster_session_private.staff_deadline(false,true);
    return jsonb_build_object('ended',true);
  end if;
  if action = 'session_end' and kind in ('central','spacetech') then
    target_schema := case kind when 'central' then 'central_poster_private' else 'poster_private' end;
    if payload->>'session' ~ '^[0-9a-f]{64}$'
       and payload->>'id' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      execute format('delete from %I.sessions where token_hash=$1 and poster_id=$2::uuid',target_schema)
        using extensions.digest(payload->>'session','sha256'),payload->>'id';
    end if;
    return jsonb_build_object('ended',true);
  end if;
  if action in ('session_touch','session_status') then
    engine_action := case when kind='staff' then 'list'
                          when nullif(payload->>'id','') is not null then 'load'
                          else 'manage' end;
  end if;
  execute format('select poster_session_private.%I($1,$2)',rpc_name||'_before_idle')
    into result using engine_action,payload;
  if result ? 'error' then return result; end if;
  if actor is not null then
    deadline := poster_session_private.staff_deadline(action='session_touch',false);
  elsif kind in ('central','spacetech') and payload->>'session' ~ '^[0-9a-f]{64}$' then
    target_schema := case kind when 'central' then 'central_poster_private' else 'poster_private' end;
    session_hash := extensions.digest(payload->>'session','sha256');
    if action in ('create','resume','session_touch') then
      execute format(
        'update %I.sessions set expires_at=clock_timestamp()+interval ''90 minutes''
         where token_hash=$1 and expires_at>clock_timestamp()
         returning expires_at',target_schema)
        into deadline using session_hash;
    else
      execute format('select expires_at from %I.sessions where token_hash=$1 and expires_at>clock_timestamp()',target_schema)
        into deadline using session_hash;
    end if;
  end if;
  if deadline is not null then
    result := result || jsonb_build_object('_session',jsonb_build_object(
      'expiresAt',deadline,'serverTime',clock_timestamp()));
  end if;
  return result;
end $$;
revoke all on function poster_session_private.dispatch(text,text,text,jsonb) from public,anon,authenticated;

-- Keep the original engines (including their activity permissions and rollout
-- guards) as the only authority for poster access. They cannot be called by
-- browser roles after moving behind these wrappers.
do $$
declare spec record; old_name text;
begin
  for spec in select * from (values
    ('central_poster','central'),
    ('spacetech_poster','spacetech'),
    ('central_poster_school_logo','staff'),
    ('spacetech_school_logo','staff'),
    ('poster_activity_archive','staff')
  ) t(rpc,kind) loop
    if to_regprocedure(format('public.%I(text,jsonb)',spec.rpc)) is null then
      if spec.rpc = 'spacetech_poster' then
        raise notice 'SpaceTech RPC absent: install its existing migrations before enabling SpaceTech';
      end if;
      continue;
    end if;
    old_name := spec.rpc || '_before_idle';
    execute format('alter function public.%I(text,jsonb) set schema poster_session_private',spec.rpc);
    execute format('alter function poster_session_private.%I(text,jsonb) rename to %I',spec.rpc,old_name);
    execute format('revoke all on function poster_session_private.%I(text,jsonb) from public,anon,authenticated',old_name);
    execute format($wrapper$
      create function public.%I(p_action text,p jsonb default '{}'::jsonb)
      returns jsonb language sql security definer set search_path=pg_catalog as
      $body$select poster_session_private.dispatch(%L,%L,p_action,p)$body$
    $wrapper$,spec.rpc,spec.rpc,spec.kind);
    execute format('revoke all on function public.%I(text,jsonb) from public,anon,authenticated',spec.rpc);
    if spec.kind = 'staff' then
      execute format('grant execute on function public.%I(text,jsonb) to authenticated',spec.rpc);
    else
      execute format('grant execute on function public.%I(text,jsonb) to anon,authenticated',spec.rpc);
    end if;
  end loop;
end $$;

-- Existing sessions are not granted a new eight-hour window by this migration.
do $$
declare target_schema text;
begin
  foreach target_schema in array array['poster_private','central_poster_private'] loop
    if to_regclass(format('%I.sessions',target_schema)) is not null then
      execute format('update %I.sessions set expires_at=least(expires_at,clock_timestamp()+interval ''90 minutes'')',target_schema);
    end if;
  end loop;
end $$;
notify pgrst,'reload schema';
commit;
