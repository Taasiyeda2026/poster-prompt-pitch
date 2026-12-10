-- Isolated Admin Sandbox & Master Code for all poster programs (Central + Legacy SpaceTech + Biomimicry).
-- Keeps sandbox groups strictly separated from public.activities, real posters, submissions, and reports.
begin;

create schema if not exists poster_sandbox_private;
revoke all on schema poster_sandbox_private from public, anon, authenticated;

create table if not exists poster_sandbox_private.master_codes (
  id integer primary key default 1 check (id = 1),
  code_hash text not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists poster_sandbox_private.unlock_tokens (
  token_hash bytea primary key,
  user_id text not null,
  expires_at timestamptz not null
);

create table if not exists poster_sandbox_private.posters (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null,
  program text not null check (program ~ '^[a-z][a-z0-9-]{0,63}$'),
  state jsonb not null default '{"values":{},"media":{},"modules":{}}'::jsonb,
  revision bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, program)
);

create table if not exists poster_sandbox_private.sessions (
  token_hash bytea primary key,
  poster_id uuid not null references poster_sandbox_private.posters(id) on delete cascade,
  owner_user_id text not null,
  expires_at timestamptz not null
);
create index if not exists poster_sandbox_sessions_poster_idx
  on poster_sandbox_private.sessions(poster_id);

create table if not exists poster_sandbox_private.attempts (
  action text not null,
  window_seconds integer not null,
  bucket bigint not null,
  used integer not null,
  primary key (action, window_seconds, bucket)
);

alter table poster_sandbox_private.master_codes enable row level security;
alter table poster_sandbox_private.unlock_tokens enable row level security;
alter table poster_sandbox_private.posters enable row level security;
alter table poster_sandbox_private.sessions enable row level security;
alter table poster_sandbox_private.attempts enable row level security;

create or replace function poster_sandbox_private.token_hash(p_token text)
returns bytea language sql immutable set search_path = pg_catalog as $$
  select case
    when p_token is not null and p_token ~ '^[0-9a-f]{64}$'
      then extensions.digest(p_token, 'sha256')
    else null
  end
$$;
revoke all on function poster_sandbox_private.token_hash(text) from public, anon, authenticated;

create or replace function poster_sandbox_private.admit(p_action text, p_seconds integer, p_limit integer)
returns boolean language plpgsql set search_path = pg_catalog as $$
declare
  current_bucket bigint := floor(extract(epoch from clock_timestamp()) / p_seconds);
  hits integer;
begin
  insert into poster_sandbox_private.attempts(action, window_seconds, bucket, used)
  values (p_action, p_seconds, current_bucket, 1)
  on conflict (action, window_seconds, bucket) do update
    set used = poster_sandbox_private.attempts.used + 1
  returning used into hits;
  return hits <= p_limit;
end $$;
revoke all on function poster_sandbox_private.admit(text, integer, integer) from public, anon, authenticated;

create or replace function poster_sandbox_private.check_budget(p_action text, p_seconds integer, p_limit integer)
returns boolean language sql stable set search_path = pg_catalog as $$
  select coalesce((
    select a.used
    from poster_sandbox_private.attempts a
    where a.action = p_action
      and a.window_seconds = p_seconds
      and a.bucket = floor(extract(epoch from clock_timestamp()) / p_seconds)
  ), 0) < p_limit
$$;
revoke all on function poster_sandbox_private.check_budget(text, integer, integer) from public, anon, authenticated;

create or replace function poster_sandbox_private.active_admin()
returns public.users language sql stable set search_path = pg_catalog as $$
  select u.*
  from public.users u
  where u.auth_user_id = auth.uid()
    and u.is_active is true
    and u.role::text = 'admin'
    and (select count(*) from public.users linked where linked.auth_user_id = auth.uid()) = 1
  limit 1
$$;
revoke all on function poster_sandbox_private.active_admin() from public, anon, authenticated;

-- Admin-only SQL Editor helper (never exposed to anon/authenticated).
create or replace function poster_sandbox_private.set_master_code(p_code text, p_updated_by text default 'sql_editor')
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  cleaned text := btrim(coalesce(p_code, ''));
begin
  if length(cleaned) < 8 or length(cleaned) > 128 then
    raise exception 'Master code must be between 8 and 128 characters';
  end if;
  insert into poster_sandbox_private.master_codes(id, code_hash, updated_at, updated_by)
  values (1, extensions.crypt(cleaned, extensions.gen_salt('bf', 10)), now(), p_updated_by)
  on conflict (id) do update
    set code_hash = excluded.code_hash,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;
  delete from poster_sandbox_private.unlock_tokens;
end $$;
revoke all on function poster_sandbox_private.set_master_code(text, text) from public, anon, authenticated;

create or replace function poster_sandbox_private.has_saved_work(p_state jsonb)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select coalesce(
    exists (
      select 1 from jsonb_each_text(case when jsonb_typeof(p_state->'values') = 'object' then p_state->'values' else '{}'::jsonb end) v
      where length(btrim(coalesce(v.value, ''))) > 0
    )
    or exists (
      select 1 from jsonb_each_text(case when jsonb_typeof(p_state->'media') = 'object' then p_state->'media' else '{}'::jsonb end) m
      where length(btrim(coalesce(m.value, ''))) > 0
    )
    or exists (
      select 1 from jsonb_each(case when jsonb_typeof(p_state->'modules') = 'object' then p_state->'modules' else '{}'::jsonb end) mod
      where mod.value is not null and mod.value <> '{}'::jsonb
        and coalesce(mod.value->'state', mod.value) <> '{}'::jsonb
    ),
    false
  )
$$;
revoke all on function poster_sandbox_private.has_saved_work(jsonb) from public, anon, authenticated;

create or replace function poster_sandbox_private.poster_info(p poster_sandbox_private.posters)
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select jsonb_build_object(
    'id', p.id,
    'activityId', null,
    'program', p.program,
    'code', 'SANDBOX',
    'sandbox', true,
    'revision', p.revision,
    'updatedAt', p.updated_at,
    'archived', false,
    'deleted', false,
    'schoolId', null,
    'schoolLogo', null,
    'schoolDefault', '',
    'classDefault', '',
    'submittedAt', null,
    'recoveryKey', encode(extensions.digest('taasiyeda:sandbox-recovery:v1:' || p.id::text || ':' || p.owner_user_id, 'sha256'), 'hex')
  )
$$;
revoke all on function poster_sandbox_private.poster_info(poster_sandbox_private.posters) from public, anon, authenticated;

create or replace function poster_sandbox_private.is_sandbox_session(p_id text, p_session text, p_program text)
returns boolean language sql stable set search_path = pg_catalog as $$
  select case
    when p_id is null or p_id !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then false
    when poster_sandbox_private.token_hash(p_session) is null then false
    else exists (
      select 1
      from poster_sandbox_private.sessions s
      join poster_sandbox_private.posters x on x.id = s.poster_id
      where s.token_hash = poster_sandbox_private.token_hash(p_session)
        and s.poster_id = p_id::uuid
        and x.program = p_program
        and s.expires_at > now()
    )
  end
$$;
revoke all on function poster_sandbox_private.is_sandbox_session(text, text, text) from public, anon, authenticated;

create or replace function poster_sandbox_private.handle_poster_action(p_kind text, p_action text, p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  session_hash bytea := poster_sandbox_private.token_hash(p->>'session');
  target_program text := case when p_kind = 'spacetech' then 'spacetech' else p->>'program' end;
  bucket_name text := case when p_kind = 'spacetech' then 'spacetech-posters' else 'central-posters' end;
  poster poster_sandbox_private.posters;
  full_state jsonb;
  existing_modules jsonb;
begin
  if session_hash is null or coalesce(p->>'id', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('error', 'denied');
  end if;

  select x.* into poster
  from poster_sandbox_private.posters x
  join poster_sandbox_private.sessions s on s.poster_id = x.id
  join public.users u on u.user_id::text = x.owner_user_id
  where x.id = (p->>'id')::uuid
    and x.program = target_program
    and s.token_hash = session_hash
    and s.expires_at > now()
    and u.is_active is true
    and u.role::text = 'admin'
  for update of x;

  if not found then
    return jsonb_build_object('error', 'denied');
  end if;

  if p_action = 'load' then
    return poster_sandbox_private.poster_info(poster) || jsonb_build_object('state', poster.state);
  elsif p_action = 'submit' then
    if (p->>'revision')::bigint is distinct from poster.revision then
      return jsonb_build_object('error', 'conflict');
    end if;
    -- Sandbox submit never writes to real submissions tables.
    return poster_sandbox_private.poster_info(poster) || jsonb_build_object('submittedAt', now());
  elsif p_action = 'logo_media' then
    return jsonb_build_object('error', 'denied');
  elsif p_action = 'media' then
    if coalesce(p->>'hash', '') !~ '^[0-9a-f]{64}$' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if p->>'mode' = 'read' and exists (
      select 1 from jsonb_each_text(coalesce(poster.state->'media', '{}'::jsonb)) m where m.value = p->>'hash'
    ) then
      return jsonb_build_object('allowed', true);
    end if;
    if p->>'mode' = 'write'
      and poster_sandbox_private.admit('sandbox_upload:' || poster.id::text, 3600, 120)
      and (select count(*) from storage.objects o
        where o.bucket_id = bucket_name and o.name like poster.id::text || '/%') < 250 then
      return jsonb_build_object('allowed', true);
    end if;
    return jsonb_build_object('error', 'denied');
  elsif p_action = 'save' then
    full_state := p->'state';
    if jsonb_typeof(full_state) is distinct from 'object'
      or jsonb_typeof(full_state->'values') is distinct from 'object'
      or jsonb_typeof(full_state->'media') is distinct from 'object' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if exists (select 1 from jsonb_each_text(full_state->'media') m
      where m.key not in ('main', 'one', 'two', 'logo', 'background') or m.value is null or m.value !~ '^[0-9a-f]{64}$')
      or full_state ? 'images' or (full_state->'design') ? 'bgImage'
      or full_state::text ~* 'data:[^,]*;base64,'
      or exists (select 1 from jsonb_each_text(full_state->'media') m
        where not exists (select 1 from storage.objects o where o.bucket_id = bucket_name
          and o.name = poster.id::text || '/' || m.value)) then
      return jsonb_build_object('error', 'invalid');
    end if;
    -- Preserve Biomimicry elementary project modules when poster editor saves.
    if target_program = 'biomimicry-elementary' then
      existing_modules := poster.state->'modules';
      if existing_modules is not null then
        full_state := jsonb_set(full_state - 'modules', '{modules}', existing_modules);
      end if;
    end if;
    if full_state = poster.state then
      return poster_sandbox_private.poster_info(poster);
    end if;
    if (p->>'revision')::bigint is distinct from poster.revision then
      return jsonb_build_object('error', 'conflict');
    end if;
    update poster_sandbox_private.posters
       set state = full_state, revision = revision + 1, updated_at = now()
     where id = poster.id
     returning * into poster;
    return poster_sandbox_private.poster_info(poster);
  end if;

  return jsonb_build_object('error', 'denied');
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('error', 'invalid');
end $$;
revoke all on function poster_sandbox_private.handle_poster_action(text, text, jsonb) from public, anon, authenticated;

create or replace function poster_sandbox_private.handle_biomimicry_module(p_action text, p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  module_id text := p->>'module';
  requested_state jsonb := p->'state';
  requested_status text := p->>'status';
  loaded jsonb;
  modules jsonb;
  entry jsonb;
  envelope jsonb;
  current_state jsonb;
  current_revision bigint;
  current_status text;
begin
  if jsonb_typeof(p) is distinct from 'object'
    or p_action is null or p_action not in ('read', 'save')
    or coalesce(p->>'id', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or octet_length(p::text) > 65536 then
    return jsonb_build_object('error', 'invalid');
  end if;
  if p->>'program' is distinct from 'biomimicry-elementary'
    or module_id is null or module_id not in ('research', 'product', 'prompt', 'pitch') then
    return jsonb_build_object('error', 'denied');
  end if;

  loaded := poster_sandbox_private.handle_poster_action('central', 'load', jsonb_build_object(
    'id', p->>'id', 'program', 'biomimicry-elementary', 'session', p->>'session'));
  if not coalesce(loaded ? 'state', false) then
    return jsonb_build_object('error', 'denied');
  end if;

  modules := coalesce(loaded#>'{state,modules}', '{}'::jsonb);
  if jsonb_typeof(modules) is distinct from 'object' then
    return jsonb_build_object('error', 'invalid');
  end if;
  entry := modules->module_id;
  current_state := coalesce(entry->'state', entry, '{}'::jsonb);
  current_status := coalesce(entry->>'status', case when entry is null then 'not_started' else 'in_progress' end);
  current_revision := coalesce((entry->>'revision')::bigint, 0);
  envelope := jsonb_build_object('schemaVersion', 1, 'revision', current_revision,
    'status', current_status, 'updatedAt', entry->'updatedAt', 'state', current_state);
  if p_action = 'read' then return envelope; end if;

  if jsonb_typeof(requested_state) is distinct from 'object'
    or requested_status is null or requested_status not in ('not_started', 'in_progress', 'completed')
    or jsonb_typeof(p->'revision') is distinct from 'number'
    or coalesce(p->>'revision', '') !~ '^[0-9]{1,15}$'
    or requested_state::text ~* 'data:[^,]*;base64,' then
    return jsonb_build_object('error', 'invalid');
  end if;
  if module_id = 'prompt' and (requested_state ? 'images' or requested_state ? 'imageHistory') then
    if (requested_state ? 'images' and jsonb_typeof(requested_state->'images') is distinct from 'object')
      or (requested_state ? 'imageHistory' and jsonb_typeof(requested_state->'imageHistory') is distinct from 'array') then
      return jsonb_build_object('error', 'invalid');
    end if;
    if exists (select 1 from jsonb_object_keys(coalesce(requested_state->'images', '{}')) slots(slot)
       where slot not in ('overview', 'usage', 'inspiration'))
      or exists (select 1 from jsonb_array_elements(coalesce(requested_state->'imageHistory', '[]')) previous
        where coalesce(previous->>'slot', '') not in ('overview', 'usage', 'inspiration'))
      or exists (select 1 from central_poster_private.biomimicry_image_hashes(requested_state) hashes(hash)
        where coalesce(hash, '') !~ '^[0-9a-f]{64}$' or not exists (
          select 1 from storage.objects o where o.bucket_id = 'central-posters'
            and o.name = (p->>'id') || '/' || hash
        )) then
      return jsonb_build_object('error', 'invalid');
    end if;
  end if;
  if requested_state = current_state and requested_status = current_status then return envelope; end if;
  if (p->>'revision')::bigint <> current_revision then
    return jsonb_build_object('error', 'conflict');
  end if;

  envelope := jsonb_build_object('schemaVersion', 1, 'revision', current_revision + 1,
    'status', requested_status, 'updatedAt', now(), 'state', requested_state);
  if entry ? 'state' then envelope := entry || envelope; end if;
  update poster_sandbox_private.posters
     set state = jsonb_set(state, '{modules}', jsonb_set(modules, array[module_id], envelope)),
         updated_at = now()
   where id = (p->>'id')::uuid and program = 'biomimicry-elementary';
  return envelope;
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('error', 'invalid');
end $$;
revoke all on function poster_sandbox_private.handle_biomimicry_module(text, jsonb) from public, anon, authenticated;

create or replace function poster_sandbox_private.handle_biomimicry_media(p_action text, p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  prompt jsonb;
begin
  if p_action is distinct from 'media' or p->>'program' is distinct from 'biomimicry-elementary'
    or octet_length(p::text) > 2048 or coalesce(p->>'hash', '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('error', 'invalid');
  end if;
  prompt := poster_sandbox_private.handle_biomimicry_module('read', p || '{"module":"prompt"}');
  if not coalesce(prompt ? 'state', false) then return jsonb_build_object('error', 'denied'); end if;
  if p->>'mode' = 'write' then
    return poster_sandbox_private.handle_poster_action('central', 'media', p);
  end if;
  if p->>'mode' = 'read' and exists (
    select 1 from central_poster_private.biomimicry_image_hashes(prompt->'state') refs(hash)
    where hash = p->>'hash'
  ) then
    return jsonb_build_object('allowed', true);
  end if;
  return jsonb_build_object('error', 'denied');
end $$;
revoke all on function poster_sandbox_private.handle_biomimicry_media(text, jsonb) from public, anon, authenticated;

-- Admin-only Sandbox Management RPC.
create or replace function public.poster_admin_sandbox(p_action text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor public.users;
  configured boolean;
  unlock_hash bytea;
  unlocked boolean := false;
  new_unlock text;
  stored_hash text;
  target_program text;
  session_hash bytea;
  poster poster_sandbox_private.posters;
  courses jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 4096 then
    return jsonb_build_object('error', 'invalid');
  end if;

  actor := poster_sandbox_private.active_admin();
  if actor.user_id is null then
    return jsonb_build_object('error', 'denied');
  end if;

  select exists(select 1 from poster_sandbox_private.master_codes where id = 1) into configured;

  if p_action = 'status' then
    unlock_hash := poster_sandbox_private.token_hash(p->>'unlockToken');
    if unlock_hash is not null then
      unlocked := exists (
        select 1 from poster_sandbox_private.unlock_tokens t
        where t.token_hash = unlock_hash and t.user_id = actor.user_id::text and t.expires_at > now()
      );
    end if;
    if unlocked then
      select coalesce(jsonb_agg(jsonb_build_object(
        'program', x.program,
        'posterId', x.id,
        'revision', x.revision,
        'updatedAt', x.updated_at,
        'hasSavedWork', poster_sandbox_private.has_saved_work(x.state)
      ) order by x.program), '[]'::jsonb)
        into courses
        from poster_sandbox_private.posters x
        where x.owner_user_id = actor.user_id::text;
      return jsonb_build_object('configured', configured, 'unlocked', true, 'courses', courses);
    end if;
    return jsonb_build_object('configured', configured, 'unlocked', false);
  end if;

  if p_action = 'unlock' then
    if not configured then
      return jsonb_build_object('error', 'not_configured');
    end if;
    if not poster_sandbox_private.check_budget('sandbox_unlock_fail:' || actor.user_id::text, 900, 5)
      or not poster_sandbox_private.admit('sandbox_unlock_try:' || actor.user_id::text, 60, 10) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
    select m.code_hash into stored_hash from poster_sandbox_private.master_codes m where m.id = 1;
    if coalesce(btrim(p->>'code'), '') = ''
      or extensions.crypt(btrim(p->>'code'), stored_hash) is distinct from stored_hash then
      perform poster_sandbox_private.admit('sandbox_unlock_fail:' || actor.user_id::text, 900, 5);
      return jsonb_build_object('error', 'code');
    end if;
    new_unlock := encode(extensions.gen_random_bytes(32), 'hex');
    delete from poster_sandbox_private.unlock_tokens where expires_at <= now();
    insert into poster_sandbox_private.unlock_tokens(token_hash, user_id, expires_at)
    values (poster_sandbox_private.token_hash(new_unlock), actor.user_id::text, now() + interval '4 hours');
    select coalesce(jsonb_agg(jsonb_build_object(
      'program', x.program,
      'posterId', x.id,
      'revision', x.revision,
      'updatedAt', x.updated_at,
      'hasSavedWork', poster_sandbox_private.has_saved_work(x.state)
    ) order by x.program), '[]'::jsonb)
      into courses
      from poster_sandbox_private.posters x
      where x.owner_user_id = actor.user_id::text;
    return jsonb_build_object('unlocked', true, 'unlockToken', new_unlock, 'courses', courses);
  end if;

  -- All subsequent actions require a valid unlock token belonging to this admin.
  unlock_hash := poster_sandbox_private.token_hash(p->>'unlockToken');
  if unlock_hash is null or not exists (
    select 1 from poster_sandbox_private.unlock_tokens t
    where t.token_hash = unlock_hash and t.user_id = actor.user_id::text and t.expires_at > now()
  ) then
    return jsonb_build_object('error', 'unlock_required');
  end if;

  target_program := p->>'program';
  if target_program is null or target_program !~ '^[a-z][a-z0-9-]{0,63}$' then
    return jsonb_build_object('error', 'invalid');
  end if;

  if p_action = 'enter' then
    session_hash := poster_sandbox_private.token_hash(p->>'session');
    if session_hash is null then
      return jsonb_build_object('error', 'invalid');
    end if;
    insert into poster_sandbox_private.posters(owner_user_id, program)
    values (actor.user_id::text, target_program)
    on conflict (owner_user_id, program) do nothing;
    select x.* into poster
      from poster_sandbox_private.posters x
      where x.owner_user_id = actor.user_id::text and x.program = target_program;
    delete from poster_sandbox_private.sessions where expires_at <= now();
    insert into poster_sandbox_private.sessions(token_hash, poster_id, owner_user_id, expires_at)
    values (session_hash, poster.id, actor.user_id::text, now() + interval '8 hours')
    on conflict (token_hash) do update
      set poster_id = excluded.poster_id, expires_at = excluded.expires_at;
    return poster_sandbox_private.poster_info(poster) || jsonb_build_object('state', poster.state);
  end if;

  if p_action = 'reset' then
    if coalesce(p->>'confirm', '') <> 'true' then
      return jsonb_build_object('error', 'invalid');
    end if;
    select x.* into poster
      from poster_sandbox_private.posters x
      where x.owner_user_id = actor.user_id::text and x.program = target_program
      for update;
    if found then
      delete from poster_sandbox_private.sessions where poster_id = poster.id;
      update poster_sandbox_private.posters
         set state = '{"values":{},"media":{},"modules":{}}'::jsonb,
             revision = 0,
             updated_at = now()
       where id = poster.id
       returning * into poster;
    end if;
    return jsonb_build_object('reset', true, 'program', target_program, 'posterId', poster.id);
  end if;

  return jsonb_build_object('error', 'invalid');
end $$;
revoke all on function public.poster_admin_sandbox(text, jsonb) from public, anon, authenticated;
grant execute on function public.poster_admin_sandbox(text, jsonb) to authenticated;

-- Wrap existing public RPCs to route verified sandbox sessions cleanly without touching real data.
do $$
begin
  if to_regprocedure('poster_sandbox_private.central_poster_before_sandbox(text,jsonb)') is null then
    alter function public.central_poster(text, jsonb) set schema poster_sandbox_private;
    alter function poster_sandbox_private.central_poster(text, jsonb) rename to central_poster_before_sandbox;
    revoke all on function poster_sandbox_private.central_poster_before_sandbox(text, jsonb) from public, anon, authenticated;
  end if;
end $$;

create or replace function public.central_poster(p_action text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
begin
  if jsonb_typeof(p) = 'object' and p_action in ('load', 'save', 'media', 'submit', 'logo_media')
    and poster_sandbox_private.is_sandbox_session(p->>'id', p->>'session', p->>'program') then
    return poster_sandbox_private.handle_poster_action('central', p_action, p);
  end if;
  return poster_sandbox_private.central_poster_before_sandbox(p_action, p);
end $$;
revoke all on function public.central_poster(text, jsonb) from public, anon, authenticated;
grant execute on function public.central_poster(text, jsonb) to anon, authenticated;

do $$
begin
  if to_regprocedure('public.spacetech_poster(text,jsonb)') is not null then
    if to_regprocedure('poster_sandbox_private.spacetech_poster_before_sandbox(text,jsonb)') is null then
      alter function public.spacetech_poster(text, jsonb) set schema poster_sandbox_private;
      alter function poster_sandbox_private.spacetech_poster(text, jsonb) rename to spacetech_poster_before_sandbox;
      revoke all on function poster_sandbox_private.spacetech_poster_before_sandbox(text, jsonb) from public, anon, authenticated;
    end if;
    execute $fn$
      create or replace function public.spacetech_poster(p_action text, p jsonb default '{}'::jsonb)
      returns jsonb language plpgsql security definer set search_path = pg_catalog as $body$
      begin
        if jsonb_typeof(p) = 'object' and p_action in ('load', 'save', 'media', 'submit', 'logo_media')
          and poster_sandbox_private.is_sandbox_session(p->>'id', p->>'session', 'spacetech') then
          return poster_sandbox_private.handle_poster_action('spacetech', p_action, p);
        end if;
        return poster_sandbox_private.spacetech_poster_before_sandbox(p_action, p);
      end $body$;
    $fn$;
    revoke all on function public.spacetech_poster(text, jsonb) from public, anon, authenticated;
    grant execute on function public.spacetech_poster(text, jsonb) to anon, authenticated;
  end if;
end $$;

do $$
begin
  if to_regprocedure('public.spacetech_poster_recovery(jsonb)') is not null
    and to_regprocedure('poster_sandbox_private.spacetech_poster_recovery_before_sandbox(jsonb)') is null then
    alter function public.spacetech_poster_recovery(jsonb) set schema poster_sandbox_private;
    alter function poster_sandbox_private.spacetech_poster_recovery(jsonb) rename to spacetech_poster_recovery_before_sandbox;
    revoke all on function poster_sandbox_private.spacetech_poster_recovery_before_sandbox(jsonb) from public, anon, authenticated;
  end if;
end $$;

create or replace function public.spacetech_poster_recovery(p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  loaded jsonb;
begin
  if jsonb_typeof(p) = 'object'
    and poster_sandbox_private.is_sandbox_session(p->>'id', p->>'session', 'spacetech') then
    loaded := poster_sandbox_private.handle_poster_action('spacetech', 'load', p);
    if loaded ? 'recoveryKey' then
      return jsonb_build_object('recoveryKey', loaded->>'recoveryKey');
    end if;
    return jsonb_build_object('error', 'denied');
  end if;
  return poster_sandbox_private.spacetech_poster_recovery_before_sandbox(p);
end $$;
revoke all on function public.spacetech_poster_recovery(jsonb) from public, anon, authenticated;
grant execute on function public.spacetech_poster_recovery(jsonb) to anon, authenticated;

do $$
begin
  if to_regprocedure('public.biomimicry_project_module(text,jsonb)') is not null
    and to_regprocedure('poster_sandbox_private.biomimicry_project_module_before_sandbox(text,jsonb)') is null then
    alter function public.biomimicry_project_module(text, jsonb) set schema poster_sandbox_private;
    alter function poster_sandbox_private.biomimicry_project_module(text, jsonb) rename to biomimicry_project_module_before_sandbox;
    revoke all on function poster_sandbox_private.biomimicry_project_module_before_sandbox(text, jsonb) from public, anon, authenticated;
  end if;
end $$;

create or replace function public.biomimicry_project_module(p_action text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
begin
  if jsonb_typeof(p) = 'object'
    and poster_sandbox_private.is_sandbox_session(p->>'id', p->>'session', 'biomimicry-elementary') then
    return poster_sandbox_private.handle_biomimicry_module(p_action, p);
  end if;
  return poster_sandbox_private.biomimicry_project_module_before_sandbox(p_action, p);
end $$;
revoke all on function public.biomimicry_project_module(text, jsonb) from public, anon, authenticated;
grant execute on function public.biomimicry_project_module(text, jsonb) to anon, authenticated;

do $$
begin
  if to_regprocedure('public.biomimicry_project_media(text,jsonb)') is not null
    and to_regprocedure('poster_sandbox_private.biomimicry_project_media_before_sandbox(text,jsonb)') is null then
    alter function public.biomimicry_project_media(text, jsonb) set schema poster_sandbox_private;
    alter function poster_sandbox_private.biomimicry_project_media(text, jsonb) rename to biomimicry_project_media_before_sandbox;
    revoke all on function poster_sandbox_private.biomimicry_project_media_before_sandbox(text, jsonb) from public, anon, authenticated;
  end if;
end $$;

create or replace function public.biomimicry_project_media(p_action text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
begin
  if jsonb_typeof(p) = 'object'
    and poster_sandbox_private.is_sandbox_session(p->>'id', p->>'session', 'biomimicry-elementary') then
    return poster_sandbox_private.handle_biomimicry_media(p_action, p);
  end if;
  return poster_sandbox_private.biomimicry_project_media_before_sandbox(p_action, p);
end $$;
revoke all on function public.biomimicry_project_media(text, jsonb) from public, anon, authenticated;
grant execute on function public.biomimicry_project_media(text, jsonb) to anon, authenticated;

do $$
begin
  if to_regprocedure('public.poster_shared_school_logo(text,jsonb)') is not null
    and to_regprocedure('poster_sandbox_private.poster_shared_school_logo_before_sandbox(text,jsonb)') is null then
    alter function public.poster_shared_school_logo(text, jsonb) set schema poster_sandbox_private;
    alter function poster_sandbox_private.poster_shared_school_logo(text, jsonb) rename to poster_shared_school_logo_before_sandbox;
    revoke all on function poster_sandbox_private.poster_shared_school_logo_before_sandbox(text, jsonb) from public, anon, authenticated;
  end if;
end $$;

create or replace function public.poster_shared_school_logo(p_action text, p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
begin
  if jsonb_typeof(p) = 'object' and p_action = 'poster_logo'
    and poster_sandbox_private.is_sandbox_session(p->>'id', p->>'session', p->>'program') then
    return jsonb_build_object('logo', null);
  end if;
  return poster_sandbox_private.poster_shared_school_logo_before_sandbox(p_action, p);
end $$;
revoke all on function public.poster_shared_school_logo(text, jsonb) from public, anon, authenticated;
grant execute on function public.poster_shared_school_logo(text, jsonb) to anon, authenticated;

create or replace function public.central_poster_end_session(program_slug text, poster_id uuid, session_token text)
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  delete from central_poster_private.sessions s
  using central_poster_private.posters p
  where p.id = $2 and p.program = $1 and s.poster_id = p.id
    and s.token_hash = central_poster_private.token_hash($3);
  if $1 = 'spacetech' and to_regclass('poster_private.sessions') is not null then
    delete from poster_private.sessions s
    where s.poster_id = $2 and s.token_hash = central_poster_private.token_hash($3);
  end if;
  delete from poster_sandbox_private.sessions s
  where s.poster_id = $2 and s.token_hash = poster_sandbox_private.token_hash($3);
end $$;
revoke all on function public.central_poster_end_session(text, uuid, text) from public;
grant execute on function public.central_poster_end_session(text, uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
