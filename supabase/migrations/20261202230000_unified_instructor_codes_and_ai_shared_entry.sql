-- Unify permanent 4-digit instructor codes across SpaceTech and Central,
-- distinguish invalid instructor codes from valid codes with no assigned activities,
-- allow shared student entry between artificial-intelligence (9545) and applied-ai (53819)
-- while keeping program identity and data separation intact, and add the scoped
-- admin/activities_manager instructor codes directory RPC.

create table if not exists central_poster_private.instructor_code_aliases (
  code text primary key check (code ~ '^[0-9]{4}$'),
  user_id text not null references central_poster_private.instructor_codes(user_id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table central_poster_private.instructor_code_aliases enable row level security;

create or replace function central_poster_private.ensure_instructor_code(p_user_id text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_code text;
  v_sp_code text;
  v_has_sp boolean := to_regclass('poster_private.instructor_codes') is not null;
  v_candidate text;
  v_exists boolean;
  n integer;
begin
  if nullif(btrim(p_user_id), '') is null then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id, 94217));

  select c.code into v_code
  from central_poster_private.instructor_codes c
  where c.user_id = p_user_id;

  if v_code is not null then
    if v_has_sp then
      execute 'select code from poster_private.instructor_codes where user_id = $1'
        into v_sp_code using p_user_id;
      if v_sp_code is distinct from v_code then
        if v_sp_code is not null then
          insert into central_poster_private.instructor_code_aliases(code, user_id)
          values (v_sp_code, p_user_id)
          on conflict (code) do nothing;
        end if;
        execute 'insert into poster_private.instructor_codes(user_id, code) values ($1, $2)
                 on conflict (user_id) do update set code = excluded.code'
          using p_user_id, v_code;
      end if;
    end if;
    return v_code;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('central_poster:instructor_code_alloc', 94217));

  -- Re-check after acquiring global allocation lock.
  select c.code into v_code
  from central_poster_private.instructor_codes c
  where c.user_id = p_user_id;
  if v_code is not null then
    return v_code;
  end if;

  if v_has_sp then
    execute 'select code from poster_private.instructor_codes where user_id = $1'
      into v_sp_code using p_user_id;
    if v_sp_code is not null then
      if not exists (select 1 from central_poster_private.instructor_codes c where c.code = v_sp_code)
         and not exists (select 1 from central_poster_private.instructor_code_aliases a where a.code = v_sp_code and a.user_id <> p_user_id) then
        insert into central_poster_private.instructor_codes(user_id, code)
        values (p_user_id, v_sp_code)
        on conflict (user_id) do nothing
        returning code into v_code;
        if v_code is not null then
          return v_code;
        end if;
      end if;
    end if;
  end if;

  for n in 1..100 loop
    v_candidate := lpad(central_poster_private.random_number(10000)::text, 4, '0');
    if exists (select 1 from central_poster_private.instructor_codes c where c.code = v_candidate)
       or exists (select 1 from central_poster_private.instructor_code_aliases a where a.code = v_candidate) then
      continue;
    end if;
    if v_has_sp then
      execute 'select exists(select 1 from poster_private.instructor_codes where code = $1 and user_id <> $2)'
        into v_exists using v_candidate, p_user_id;
      if v_exists then
        continue;
      end if;
    end if;

    insert into central_poster_private.instructor_codes(user_id, code)
    values (p_user_id, v_candidate)
    on conflict do nothing
    returning code into v_code;

    if v_code is not null then
      if v_has_sp then
        if v_sp_code is not null and v_sp_code <> v_code then
          insert into central_poster_private.instructor_code_aliases(code, user_id)
          values (v_sp_code, p_user_id)
          on conflict (code) do nothing;
        end if;
        execute 'insert into poster_private.instructor_codes(user_id, code) values ($1, $2)
                 on conflict (user_id) do update set code = excluded.code'
          using p_user_id, v_code;
      end if;
      return v_code;
    end if;
  end loop;

  return null;
end
$$;
revoke all on function central_poster_private.ensure_instructor_code(text) from public, anon, authenticated;

create or replace function central_poster_private.resolve_instructor_by_code(p_code text)
returns setof public.users
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_user_id text;
begin
  if coalesce(p_code, '') !~ '^[0-9]{4}$' then
    return;
  end if;

  select c.user_id into v_user_id
  from central_poster_private.instructor_codes c
  where c.code = p_code;

  if v_user_id is null then
    select a.user_id into v_user_id
    from central_poster_private.instructor_code_aliases a
    where a.code = p_code;
  end if;

  if v_user_id is null and to_regclass('poster_private.instructor_codes') is not null then
    execute 'select user_id from poster_private.instructor_codes where code = $1'
      into v_user_id using p_code;
  end if;

  if v_user_id is null then
    return;
  end if;

  return query
    select u.*
    from public.users u
    where u.user_id::text = v_user_id
      and u.is_active is true
      and u.role::text = 'instructor'
    limit 1;
end
$$;
revoke all on function central_poster_private.resolve_instructor_by_code(text) from public, anon, authenticated;

-- Reconcile existing instructor codes across SpaceTech and Central and allocate
-- a permanent unified code for every active instructor.
do $reconcile$
declare
  v_has_sp boolean := to_regclass('poster_private.instructor_codes') is not null;
  rec record;
begin
  if v_has_sp then
    -- First record any differing SpaceTech codes as aliases and align them to the canonical Central code.
    for rec in execute $q$
      select c.user_id, c.code as central_code, p.code as sp_code
      from central_poster_private.instructor_codes c
      join poster_private.instructor_codes p on p.user_id = c.user_id
      where p.code <> c.code
    $q$ loop
      insert into central_poster_private.instructor_code_aliases(code, user_id)
      values (rec.sp_code, rec.user_id)
      on conflict (code) do nothing;

      -- Only overwrite if no other user holds central_code in poster_private.instructor_codes.
      execute $q$
        update poster_private.instructor_codes
        set code = $2
        where user_id = $1
          and not exists (
            select 1 from poster_private.instructor_codes other
            where other.code = $2 and other.user_id <> $1
          )
      $q$ using rec.user_id, rec.central_code;
    end loop;

    -- Preserve all SpaceTech-only codes by syncing them into Central.
    for rec in execute $q$
      select p.user_id
      from poster_private.instructor_codes p
      left join central_poster_private.instructor_codes c on c.user_id = p.user_id
      where c.user_id is null
    $q$ loop
      perform central_poster_private.ensure_instructor_code(rec.user_id);
    end loop;

    -- Sync any Central-only rows back into SpaceTech.
    for rec in
      select c.user_id from central_poster_private.instructor_codes c
    loop
      perform central_poster_private.ensure_instructor_code(rec.user_id);
    end loop;
  end if;

  -- Ensure every currently active instructor has a permanent unified code.
  for rec in
    select u.user_id::text as user_id
    from public.users u
    where u.is_active is true and u.role::text = 'instructor'
    order by u.user_id::text
  loop
    perform central_poster_private.ensure_instructor_code(rec.user_id);
  end loop;
end
$reconcile$;

create or replace function central_poster_private.shared_entry_programs(p_program text)
returns text[]
language sql
stable
set search_path = pg_catalog
as $$
  select case
    when p_program in ('artificial-intelligence', 'applied-ai') then
      coalesce(
        (select array_agg(r.program order by case when r.program = p_program then 0 else 1 end, r.program)
         from central_poster_private.program_rollout r
         where r.program in ('artificial-intelligence', 'applied-ai')
           and r.cloud_enabled is true
           and r.modules->>'poster' = 'true'),
        array[p_program]
      )
    else array[p_program]
  end
$$;
revoke all on function central_poster_private.shared_entry_programs(text) from public, anon, authenticated;

create or replace function central_poster_private.activity_program(a public.activities, p_programs text[])
returns text
language sql
stable
set search_path = pg_catalog
as $$
  select m.program
  from central_poster_private.program_activities m
  where a.activity_season = central_poster_private.active_activity_season()
    and m.gefen_number = a.gefen_number
    and m.season = a.activity_season
    and m.program = any(p_programs)
  order by array_position(p_programs, m.program)
  limit 1
$$;
revoke all on function central_poster_private.activity_program(public.activities, text[]) from public, anon, authenticated;

create or replace function central_poster_private.poster_info(p central_poster_private.posters)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'id', p.id,
    'activityId', p.activity_id,
    'program', p.program,
    'code', p.code,
    'revision', p.revision,
    'updatedAt', p.updated_at,
    'archived', p.archived_at is not null,
    'deleted', p.deleted_at is not null,
    'schoolId', a.school_id::text,
    'schoolLogo', l.image_hash,
    'schoolDefault', coalesce(a.school, ''),
    'classDefault', coalesce(nullif(a.class_group, ''), a.grade, ''),
    'submittedAt', (select s.submitted_at from central_poster_private.submissions s where s.poster_id = p.id and s.revision = p.revision)
  )
  from public.activities a
  left join central_poster_private.school_logos l
    on l.school_id = a.school_id and l.program = p.program
  where a.row_id = p.activity_id
$$;
revoke all on function central_poster_private.poster_info(central_poster_private.posters) from public, anon, authenticated;

create or replace function central_poster_private.central_poster(p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  actor public.users;
  instructor public.users;
  activity public.activities;
  poster central_poster_private.posters;
  instructor_code text;
  generated_code text;
  ticket bytea := central_poster_private.token_hash(p->>'ticket');
  session_hash bytea := central_poster_private.token_hash(p->>'session');
  entry_programs text[];
  target_program text;
  result jsonb;
  full_state jsonb;
  staff boolean;
  admin boolean;
  permitted boolean;
  n integer;
  code_allocated boolean := false;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 65536 then
    return jsonb_build_object('error', 'invalid');
  end if;

  if not exists (select 1 from central_poster_private.program_activities m where m.program = p->>'program') then
    return jsonb_build_object('error', 'denied');
  end if;

  select u.* into actor from public.users u
    where u.auth_user_id = auth.uid() and u.is_active is true
      and (u.role::text in ('instructor', 'activities_manager', 'admin') or central_poster_private.has_global_poster_permission(u))
      and (select count(*) from public.users linked where linked.auth_user_id = auth.uid()) = 1;
  staff := actor.user_id is not null;
  admin := staff and (actor.role::text = 'admin' or (p->>'program' = 'spacetech' and central_poster_private.has_global_poster_permission(actor)));

  if p_action = 'activities' then
    if ticket is null or coalesce(p->>'code', '') !~ '^[0-9]{4}$' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if not central_poster_private.code_failure_budget(p_action) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
    select u.* into instructor
      from central_poster_private.resolve_instructor_by_code(p->>'code') u;
    if instructor.user_id is null then
      perform central_poster_private.charge_code_failure(p_action);
      return jsonb_build_object('error', 'code');
    end if;
    if not central_poster_private.admit(p_action || ':' || instructor.user_id::text, 60, 120)
      or not central_poster_private.admit(p_action || ':' || instructor.user_id::text, 86400, 2400) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
    entry_programs := central_poster_private.shared_entry_programs(p->>'program');
    select coalesce(jsonb_agg(
      (central_poster_private.activity_info(a) || jsonb_build_object('program', central_poster_private.activity_program(a, entry_programs)))
      order by a.school, a.grade, a.class_group, a.row_id
    ), '[]')
      into result from public.activities a
      where central_poster_private.activity_member(a, instructor.emp_id::text)
        and central_poster_private.activity_program(a, entry_programs) is not null;
    if result = '[]'::jsonb then
      return jsonb_build_object('error', 'no_activities');
    end if;
    perform central_poster_private.ensure_instructor_code(instructor.user_id::text);
    insert into central_poster_private.tickets values (ticket, p->>'program', instructor.user_id::text, now() + interval '20 minutes')
      on conflict do nothing;
    return jsonb_build_object('activities', result);
  end if;

  if p_action = 'create' then
    if ticket is null or session_hash is null or (p->>'requestId') is null
      or jsonb_typeof(p->'participants') is distinct from 'array' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if jsonb_array_length(p->'participants') not between 0 and 8
      or exists (select 1 from jsonb_array_elements(p->'participants') entry
        where jsonb_typeof(entry) <> 'string' or length(btrim(entry #>> '{}')) not between 1 and 80) then
      return jsonb_build_object('error', 'invalid');
    end if;
    -- Lock the ticket to serialize retries and allow only one creation per lookup.
    perform 1 from central_poster_private.tickets t where t.token_hash = ticket and t.program = p->>'program' and t.expires_at > now() for update;
    if not found then return jsonb_build_object('error', 'code'); end if;
    select u.* into instructor from central_poster_private.tickets t
      join public.users u on t.instructor_id = u.user_id::text
      where t.token_hash = ticket and u.is_active is true and u.role::text = 'instructor';
    entry_programs := central_poster_private.shared_entry_programs(p->>'program');
    select a.*
      into activity
      from public.activities a
      where a.row_id = p->>'activityId'
        and central_poster_private.activity_member(a, instructor.emp_id::text)
        and central_poster_private.activity_program(a, entry_programs) is not null;
    if not found then return jsonb_build_object('error', 'denied'); end if;
    target_program := central_poster_private.activity_program(activity, entry_programs);
    if target_program is null then return jsonb_build_object('error', 'denied'); end if;
    select x.* into poster from central_poster_private.posters x where x.ticket_hash = ticket;
    if found then
      if poster.creation_id <> (p->>'requestId')::uuid or poster.activity_id <> activity.row_id or poster.program <> target_program
        or poster.deleted_at is not null or poster.archived_at is not null then
        return jsonb_build_object('error', 'denied');
      end if;
    else
      full_state := jsonb_build_object('values', jsonb_build_object(
        'poster-school', coalesce(activity.school, ''),
        'poster-class', coalesce(nullif(activity.class_group, ''), activity.grade, ''),
        'poster-students', coalesce((select string_agg(entry, ', ' order by ordinal)
          from jsonb_array_elements_text(p->'participants') with ordinality as names(entry, ordinal)), '')),
        'participants', p->'participants');
      for n in 1..40 loop
        generated_code := (100000 + central_poster_private.random_number(900000))::text;
        insert into central_poster_private.issued_codes values (generated_code) on conflict do nothing;
        continue when not found;
        insert into central_poster_private.posters(activity_id, program, code, creation_id, ticket_hash, state)
          values (activity.row_id, target_program, generated_code, (p->>'requestId')::uuid, ticket, full_state)
          returning * into poster;
        exit;
      end loop;
      if poster.id is null then return jsonb_build_object('error', 'capacity'); end if;
    end if;
    insert into central_poster_private.sessions values (session_hash, poster.id, now() + interval '8 hours')
      on conflict do nothing;
    return central_poster_private.poster_info(poster) || jsonb_build_object('state', poster.state);
  end if;

  if p_action = 'resume' then
    if session_hash is null or coalesce(p->>'code', '') !~ '^[1-9][0-9]{5}$' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if not central_poster_private.code_failure_budget(p_action) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
    entry_programs := central_poster_private.shared_entry_programs(p->>'program');
    select x.* into poster from central_poster_private.posters x
      where x.code = p->>'code' and x.program = any(entry_programs) and x.deleted_at is null and x.archived_at is null
        and exists (select 1 from public.activities a where a.row_id = x.activity_id and central_poster_private.activity_in_scope(a, x.program));
    if not found then
      perform central_poster_private.charge_code_failure(p_action);
      return jsonb_build_object('error', 'code');
    end if;
    if not central_poster_private.admit(p_action || ':' || poster.id::text, 60, 20)
      or not central_poster_private.admit(p_action || ':' || poster.id::text, 86400, 200) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
    insert into central_poster_private.sessions values (session_hash, poster.id, now() + interval '8 hours')
      on conflict do nothing;
    return central_poster_private.poster_info(poster) || jsonb_build_object('state', poster.state);
  end if;

  if p_action = 'manage' then
    if not staff then return jsonb_build_object('error', 'denied'); end if;
    if actor.role::text = 'instructor' then
      instructor_code := central_poster_private.ensure_instructor_code(actor.user_id::text);
      if instructor_code is null then return jsonb_build_object('error', 'capacity'); end if;
    end if;
    with scoped as (
      select a.row_id as id, central_poster_private.activity_info(a) as info,
        a.school, a.grade, a.class_group
      from public.activities a where central_poster_private.activity_in_scope(a, p->>'program')
        and central_poster_private.can_manage_activity(a, actor)
    )
    select coalesce(jsonb_agg(scoped.info || jsonb_build_object('posters', (
      select coalesce(jsonb_agg(central_poster_private.poster_info(x) || jsonb_build_object(
        'title', x.state#>>'{values,poster-project}', 'participants', x.state#>>'{values,poster-students}')
        order by x.updated_at desc), '[]')
      from central_poster_private.posters x where x.activity_id = scoped.id and x.program = p->>'program' and (admin or x.deleted_at is null)
    )) order by scoped.school, scoped.grade, scoped.class_group, scoped.id), '[]') into result
    from scoped;
    return jsonb_build_object('name', coalesce(to_jsonb(actor)->>'full_name', to_jsonb(actor)->>'name',
      to_jsonb(actor)->>'username', actor.user_id::text), 'code', instructor_code, 'admin', admin, 'activities', result);
  end if;

  select x.* into poster from central_poster_private.posters x where x.id = (p->>'id')::uuid and x.program = p->>'program' for update;
  if not found then return jsonb_build_object('error', 'denied'); end if;
  select a.* into activity from public.activities a
    where a.row_id = poster.activity_id and central_poster_private.activity_in_scope(a, p->>'program');
  if not found then return jsonb_build_object('error', 'denied'); end if;
  permitted := staff and central_poster_private.can_manage_activity(activity, actor);

  if p_action in ('delete', 'restore', 'archive', 'unarchive', 'rotate') then
    if not permitted or (p_action in ('restore', 'archive', 'unarchive') and not admin) then
      return jsonb_build_object('error', 'denied');
    end if;
    if p_action = 'rotate' then
      if poster.deleted_at is not null or poster.archived_at is not null then
        return jsonb_build_object('error', 'denied');
      end if;
      for n in 1..40 loop
        generated_code := (100000 + central_poster_private.random_number(900000))::text;
        insert into central_poster_private.issued_codes values (generated_code) on conflict do nothing;
        if found then
          code_allocated := true;
          update central_poster_private.posters set code = generated_code where id = poster.id returning * into poster;
          exit;
        end if;
      end loop;
      if not code_allocated then return jsonb_build_object('error','capacity'); end if;
      delete from central_poster_private.sessions where poster_id = poster.id;
    else
      update central_poster_private.posters set
        deleted_at = case p_action when 'delete' then coalesce(deleted_at, now()) when 'restore' then null else deleted_at end,
        archived_at = case p_action when 'archive' then coalesce(archived_at, now()) when 'unarchive' then null else archived_at end
        where id = poster.id returning * into poster;
      if p_action in ('archive', 'delete') then delete from central_poster_private.sessions where poster_id = poster.id; end if;
    end if;
    return central_poster_private.poster_info(poster);
  end if;

  if poster.deleted_at is not null or (poster.archived_at is not null and not permitted)
    or (not permitted and not exists (select 1 from central_poster_private.sessions s
      where s.token_hash = session_hash and s.poster_id = poster.id and s.expires_at > now())) then
    return jsonb_build_object('error', 'denied');
  end if;

  if p_action = 'submit' then
    if poster.archived_at is not null or activity.school_id is null or
      (p->>'revision')::bigint is distinct from poster.revision then
      return jsonb_build_object('error','conflict');
    end if;
    -- One immutable receipt per saved revision; retries cannot create duplicates.
    insert into central_poster_private.submissions(poster_id,revision,activity_id,school_id,state)
    values(poster.id,poster.revision,poster.activity_id,activity.school_id,poster.state)
    on conflict(poster_id,revision) do nothing;
    return central_poster_private.poster_info(poster);
  elsif p_action = 'logo_media' then
    if p->>'mode'='read' and exists(select 1 from central_poster_private.school_logos l
      where l.school_id=activity.school_id and l.program = poster.program and l.image_hash=p->>'hash') then
      return jsonb_build_object('allowed',true,'schoolId',activity.school_id::text);
    end if;
    return jsonb_build_object('error','denied');
  elsif p_action = 'load' then
    return central_poster_private.poster_info(poster) || jsonb_build_object('state', poster.state);
  elsif p_action = 'media' then
    if coalesce(p->>'hash', '') !~ '^[0-9a-f]{64}$' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if p->>'mode' = 'read' and exists (
      select 1 from jsonb_each_text(poster.state->'media') m where m.value = p->>'hash'
    ) then
      return jsonb_build_object('allowed', true);
    end if;
    if p->>'mode' = 'write' and poster.archived_at is null
      and central_poster_private.admit('upload:' || poster.id::text, 3600, 60)
      and (select count(*) from storage.objects o
        where o.bucket_id = 'central-posters' and o.name like poster.id::text || '/%') < 250 then
      return jsonb_build_object('allowed', true);
    end if;
  elsif p_action = 'save' then
    if poster.archived_at is not null then return jsonb_build_object('error', 'denied'); end if;
    full_state := p->'state';
    if jsonb_typeof(full_state) is distinct from 'object' or jsonb_typeof(full_state->'values') is distinct from 'object'
      or jsonb_typeof(full_state->'media') is distinct from 'object' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if exists (select 1 from jsonb_each_text(full_state->'media') m
      where m.key not in ('main','one','two','logo','background') or m.value is null or m.value !~ '^[0-9a-f]{64}$')
      or full_state ? 'images' or (full_state->'design') ? 'bgImage'
      or full_state::text ~* 'data:[^,]*;base64,'
      or exists (select 1 from jsonb_each_text(full_state->'media') m
        where not exists (select 1 from storage.objects o where o.bucket_id = 'central-posters'
          and o.name = poster.id::text || '/' || m.value)) then
      return jsonb_build_object('error', 'invalid');
    end if;
    if full_state = poster.state then return central_poster_private.poster_info(poster); end if;
    if (p->>'revision')::bigint is distinct from poster.revision then
      return jsonb_build_object('error', 'conflict');
    end if;
    update central_poster_private.posters set state = full_state, revision = revision + 1, updated_at = now()
      where id = poster.id returning * into poster;
    return central_poster_private.poster_info(poster);
  end if;
  return jsonb_build_object('error', 'invalid');
exception
  when invalid_text_representation or numeric_value_out_of_range then
    return jsonb_build_object('error', 'invalid');
end
$$;
revoke all on function central_poster_private.central_poster(text, jsonb) from public, anon, authenticated;

create or replace function central_poster_private.central_poster_with_recovery(p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  result jsonb;
  recovery_key text;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 65536 then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not exists (select 1 from central_poster_private.program_rollout r
     where r.program = p->>'program' and r.cloud_enabled is true and r.modules->>'poster' = 'true') then
    return jsonb_build_object('error', 'denied');
  end if;
  result := central_poster_private.central_poster(p_action, p);
  if p_action in ('create', 'resume', 'load') and result ? 'state' then
    select encode(sha256(convert_to('taasiyeda:poster-recovery:v1:' || x.id::text, 'UTF8') || x.ticket_hash), 'hex')
      into recovery_key
      from central_poster_private.posters x
      where x.id = (result->>'id')::uuid
        and x.program = coalesce(result->>'program', p->>'program')
        and x.deleted_at is null and x.archived_at is null;
    if recovery_key is not null then
      result := result || jsonb_build_object('recoveryKey', recovery_key);
    end if;
  end if;
  return result;
end
$$;
revoke all on function central_poster_private.central_poster_with_recovery(text, jsonb) from public, anon, authenticated;

-- Update legacy SpaceTech RPC when present so SpaceTech uses the exact same
-- unified instructor codes and distinguishes invalid code vs no assigned activities.
do $spacetech_sync$
begin
  if to_regprocedure('public.spacetech_poster(text,jsonb)') is not null then
    execute $fn$
create or replace function public.spacetech_poster(p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $body$
declare
  actor public.users;
  instructor public.users;
  activity public.activities;
  poster poster_private.posters;
  instructor_code text;
  generated_code text;
  ticket bytea := poster_private.token_hash(p->>'ticket');
  session_hash bytea := poster_private.token_hash(p->>'session');
  result jsonb;
  full_state jsonb;
  staff boolean;
  admin boolean;
  permitted boolean;
  n integer;
  code_allocated boolean := false;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 65536 then
    return jsonb_build_object('error', 'invalid');
  end if;

  select u.* into actor from public.users u
    where u.auth_user_id = auth.uid() and u.is_active is true
      and (u.role::text in ('instructor', 'activities_manager', 'admin') or poster_private.has_global_poster_permission(u))
      and (select count(*) from public.users linked where linked.auth_user_id = auth.uid()) = 1;
  staff := actor.user_id is not null;
  admin := staff and (actor.role::text = 'admin' or poster_private.has_global_poster_permission(actor));

  if p_action = 'activities' then
    if ticket is null or coalesce(p->>'code', '') !~ '^[0-9]{4}$' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if not poster_private.code_failure_budget(p_action) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
    select u.* into instructor
      from central_poster_private.resolve_instructor_by_code(p->>'code') u;
    if instructor.user_id is null then
      perform poster_private.charge_code_failure(p_action);
      return jsonb_build_object('error', 'code');
    end if;
    if not poster_private.admit(p_action || ':' || instructor.user_id::text, 60, 120)
      or not poster_private.admit(p_action || ':' || instructor.user_id::text, 86400, 2400) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
    select coalesce(jsonb_agg(poster_private.activity_info(a) order by a.school, a.grade, a.class_group, a.row_id), '[]')
      into result from public.activities a
      where poster_private.activity_in_scope(a) and poster_private.activity_member(a, instructor.emp_id::text);
    if result = '[]'::jsonb then
      return jsonb_build_object('error', 'no_activities');
    end if;
    perform central_poster_private.ensure_instructor_code(instructor.user_id::text);
    insert into poster_private.tickets values (ticket, instructor.user_id::text, now() + interval '20 minutes')
      on conflict do nothing;
    return jsonb_build_object('activities', result);
  end if;

  if p_action = 'create' then
    if ticket is null or session_hash is null or (p->>'requestId') is null
      or jsonb_typeof(p->'participants') is distinct from 'array' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if jsonb_array_length(p->'participants') not between 0 and 8
      or exists (select 1 from jsonb_array_elements(p->'participants') entry
        where jsonb_typeof(entry) <> 'string' or length(btrim(entry #>> '{}')) not between 1 and 80) then
      return jsonb_build_object('error', 'invalid');
    end if;
    perform 1 from poster_private.tickets t where t.token_hash = ticket and t.expires_at > now() for update;
    if not found then return jsonb_build_object('error', 'code'); end if;
    select u.* into instructor from poster_private.tickets t
      join public.users u on t.instructor_id = u.user_id::text
      where t.token_hash = ticket and u.is_active is true and u.role::text = 'instructor';
    select a.* into activity from public.activities a
      where a.row_id = p->>'activityId' and poster_private.activity_in_scope(a)
        and poster_private.activity_member(a, instructor.emp_id::text);
    if not found then return jsonb_build_object('error', 'denied'); end if;
    select x.* into poster from poster_private.posters x where x.ticket_hash = ticket;
    if found then
      if poster.creation_id <> (p->>'requestId')::uuid or poster.activity_id <> activity.row_id
        or poster.deleted_at is not null or poster.archived_at is not null then
        return jsonb_build_object('error', 'denied');
      end if;
    else
      full_state := jsonb_build_object('values', jsonb_build_object(
        'poster-school', coalesce(activity.school, ''),
        'poster-class', coalesce(nullif(activity.class_group, ''), activity.grade, ''),
        'poster-students', coalesce((select string_agg(entry, ', ' order by ordinal)
          from jsonb_array_elements_text(p->'participants') with ordinality as names(entry, ordinal)), '')),
        'participants', p->'participants');
      for n in 1..40 loop
        generated_code := (100000 + poster_private.random_number(900000))::text;
        insert into poster_private.issued_codes values (generated_code) on conflict do nothing;
        continue when not found;
        insert into poster_private.posters(activity_id, code, creation_id, ticket_hash, state)
          values (activity.row_id, generated_code, (p->>'requestId')::uuid, ticket, full_state)
          returning * into poster;
        exit;
      end loop;
      if poster.id is null then return jsonb_build_object('error', 'capacity'); end if;
    end if;
    insert into poster_private.sessions values (session_hash, poster.id, now() + interval '8 hours')
      on conflict do nothing;
    return poster_private.poster_info(poster) || jsonb_build_object('state', poster.state);
  end if;

  if p_action = 'resume' then
    if session_hash is null or coalesce(p->>'code', '') !~ '^[1-9][0-9]{5}$' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if not poster_private.code_failure_budget(p_action) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
    select x.* into poster from poster_private.posters x
      where x.code = p->>'code' and x.deleted_at is null and x.archived_at is null
        and exists (select 1 from public.activities a where a.row_id = x.activity_id and poster_private.activity_in_scope(a));
    if not found then
      perform poster_private.charge_code_failure(p_action);
      return jsonb_build_object('error', 'code');
    end if;
    if not poster_private.admit(p_action || ':' || poster.id::text, 60, 20)
      or not poster_private.admit(p_action || ':' || poster.id::text, 86400, 200) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
    insert into poster_private.sessions values (session_hash, poster.id, now() + interval '8 hours')
      on conflict do nothing;
    return poster_private.poster_info(poster) || jsonb_build_object('state', poster.state);
  end if;

  if p_action = 'manage' then
    if not staff then return jsonb_build_object('error', 'denied'); end if;
    if actor.role::text = 'instructor' then
      instructor_code := central_poster_private.ensure_instructor_code(actor.user_id::text);
      if instructor_code is null then return jsonb_build_object('error', 'capacity'); end if;
    end if;
    with scoped as (
      select a.row_id as id, (poster_private.activity_info(a) || central_poster_private.management_activity_metadata(a)) as info,
        a.school, a.grade, a.class_group
      from public.activities a where poster_private.activity_in_scope(a)
        and poster_private.can_manage_activity(a, actor)
    )
    select coalesce(jsonb_agg(scoped.info || jsonb_build_object('posters', (
      select coalesce(jsonb_agg(poster_private.poster_info(x) || jsonb_build_object(
        'title', x.state#>>'{values,poster-project}', 'participants', x.state#>>'{values,poster-students}')
        order by x.updated_at desc), '[]')
      from poster_private.posters x where x.activity_id = scoped.id and (admin or x.deleted_at is null)
    )) order by scoped.school, scoped.grade, scoped.class_group, scoped.id), '[]') into result
    from scoped;
    return jsonb_build_object('name', coalesce(to_jsonb(actor)->>'full_name', to_jsonb(actor)->>'name',
      to_jsonb(actor)->>'username', actor.user_id::text), 'code', instructor_code, 'admin', admin, 'activities', result);
  end if;

  if p_action = 'load' then
    select x.* into poster from poster_private.posters x where x.id = (p->>'id')::uuid;
  else
    select x.* into poster from poster_private.posters x where x.id = (p->>'id')::uuid for update;
  end if;
  if not found then return jsonb_build_object('error', 'denied'); end if;
  select a.* into activity from public.activities a
    where a.row_id = poster.activity_id and poster_private.activity_in_scope(a);
  if not found then return jsonb_build_object('error', 'denied'); end if;
  permitted := staff and poster_private.can_manage_activity(activity, actor);

  if p_action in ('delete', 'restore', 'archive', 'unarchive', 'rotate') then
    if not permitted or (p_action in ('restore', 'archive', 'unarchive') and not admin) then
      return jsonb_build_object('error', 'denied');
    end if;
    if p_action = 'rotate' then
      if poster.deleted_at is not null or poster.archived_at is not null then
        return jsonb_build_object('error', 'denied');
      end if;
      for n in 1..40 loop
        generated_code := (100000 + poster_private.random_number(900000))::text;
        insert into poster_private.issued_codes values (generated_code) on conflict do nothing;
        if found then
          code_allocated := true;
          update poster_private.posters set code = generated_code where id = poster.id returning * into poster;
          exit;
        end if;
      end loop;
      if not code_allocated then return jsonb_build_object('error','capacity'); end if;
      delete from poster_private.sessions where poster_id = poster.id;
    else
      update poster_private.posters set
        deleted_at = case p_action when 'delete' then coalesce(deleted_at, now()) when 'restore' then null else deleted_at end,
        archived_at = case p_action when 'archive' then coalesce(archived_at, now()) when 'unarchive' then null else archived_at end
        where id = poster.id returning * into poster;
      if p_action in ('archive', 'delete') then delete from poster_private.sessions where poster_id = poster.id; end if;
    end if;
    return poster_private.poster_info(poster);
  end if;

  if poster.deleted_at is not null or (poster.archived_at is not null and not permitted)
    or (not permitted and not exists (select 1 from poster_private.sessions s
      where s.token_hash = session_hash and s.poster_id = poster.id and s.expires_at > now())) then
    return jsonb_build_object('error', 'denied');
  end if;

  if p_action = 'submit' then
    if poster.archived_at is not null or activity.school_id is null or
      (p->>'revision')::bigint is distinct from poster.revision then
      return jsonb_build_object('error','conflict');
    end if;
    insert into poster_private.submissions(poster_id,revision,activity_id,school_id,state)
    values(poster.id,poster.revision,poster.activity_id,activity.school_id,poster.state)
    on conflict(poster_id,revision) do nothing;
    return poster_private.poster_info(poster);
  elsif p_action = 'logo_media' then
    if p->>'mode'='read' and exists(select 1 from poster_private.school_logos l
      where l.school_id=activity.school_id and l.image_hash=p->>'hash') then
      return jsonb_build_object('allowed',true,'schoolId',activity.school_id::text);
    end if;
    return jsonb_build_object('error','denied');
  elsif p_action = 'load' then
    return poster_private.poster_info(poster) || jsonb_build_object('state', poster.state);
  elsif p_action = 'media' then
    if coalesce(p->>'hash', '') !~ '^[0-9a-f]{64}$' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if p->>'mode' = 'read' and exists (
      select 1 from jsonb_each_text(poster.state->'media') m where m.value = p->>'hash'
    ) then
      return jsonb_build_object('allowed', true);
    end if;
    if p->>'mode' = 'write' and poster.archived_at is null
      and poster_private.admit('upload:' || poster.id::text, 3600, 60)
      and (select count(*) from storage.objects o
        where o.bucket_id = 'spacetech-posters' and o.name like poster.id::text || '/%') < 250 then
      return jsonb_build_object('allowed', true);
    end if;
  elsif p_action = 'save' then
    if poster.archived_at is not null then return jsonb_build_object('error', 'denied'); end if;
    full_state := p->'state';
    if jsonb_typeof(full_state) is distinct from 'object' or jsonb_typeof(full_state->'values') is distinct from 'object'
      or jsonb_typeof(full_state->'media') is distinct from 'object' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if exists (select 1 from jsonb_each_text(full_state->'media') m
      where m.key not in ('main','one','two','logo','background') or m.value is null or m.value !~ '^[0-9a-f]{64}$')
      or full_state ? 'images' or (full_state->'design') ? 'bgImage'
      or full_state::text ~* 'data:[^,]*;base64,'
      or exists (select 1 from jsonb_each_text(full_state->'media') m
        where not exists (select 1 from storage.objects o where o.bucket_id = 'spacetech-posters'
          and o.name = poster.id::text || '/' || m.value)) then
      return jsonb_build_object('error', 'invalid');
    end if;
    if full_state = poster.state then return poster_private.poster_info(poster); end if;
    if (p->>'revision')::bigint is distinct from poster.revision then
      return jsonb_build_object('error', 'conflict');
    end if;
    update poster_private.posters set state = full_state, revision = revision + 1, updated_at = now()
      where id = poster.id returning * into poster;
    return poster_private.poster_info(poster);
  end if;
  return jsonb_build_object('error', 'invalid');
exception
  when invalid_text_representation or numeric_value_out_of_range then
    return jsonb_build_object('error', 'invalid');
end
$body$;
    $fn$;
  end if;
end
$spacetech_sync$;

-- Scoped instructor poster creation codes directory: admin & activities_manager ONLY.
create or replace function public.poster_instructor_codes(p_action text default 'list', p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  actor public.users;
  v_season text := central_poster_private.active_activity_season();
  v_instructors jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('error', 'denied');
  end if;
  if p_action is distinct from 'list' or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 2048 then
    return jsonb_build_object('error', 'invalid');
  end if;

  select u.* into actor
  from public.users u
  where u.auth_user_id = auth.uid()
    and u.is_active is true
    and u.role::text in ('admin', 'activities_manager')
    and (select count(*) from public.users linked where linked.auth_user_id = auth.uid()) = 1;

  if actor.user_id is null then
    return jsonb_build_object('error', 'denied');
  end if;

  if actor.role::text = 'activities_manager' and exists (
    select 1 from public.users u
    where u.is_active is true
      and u.role::text = 'activities_manager'
      and u.user_id is distinct from actor.user_id
      and central_poster_private.activity_manager_key(central_poster_private.manager_name(u)) =
          central_poster_private.activity_manager_key(central_poster_private.manager_name(actor))
  ) then
    return jsonb_build_object('role', actor.role::text, 'season', v_season, 'instructors', '[]'::jsonb);
  end if;

  with active_programs as (
    select pa.program, pa.gefen_number, pa.season
    from central_poster_private.program_activities pa
    where pa.season = v_season
      and (
        pa.program = 'spacetech'
        or exists (
          select 1 from central_poster_private.program_rollout r
          where r.program = pa.program
            and r.cloud_enabled is true
            and r.modules->>'poster' = 'true'
        )
      )
  ),
  scoped_instructors as (
    select
      u.user_id::text as user_id,
      u.emp_id::text as emp_id,
      coalesce(
        nullif(btrim(to_jsonb(u)->>'full_name'), ''),
        nullif(btrim(to_jsonb(u)->>'name'), ''),
        nullif(btrim(to_jsonb(u)->>'username'), ''),
        u.user_id::text
      ) as display_name
    from public.users u
    where u.is_active is true
      and u.role::text = 'instructor'
      and (
        actor.role::text = 'admin'
        or exists (
          select 1
          from public.contacts_instructors ci
          where nullif(btrim(u.emp_id::text), '') is not null
            and btrim(ci.emp_id::text) = btrim(u.emp_id::text)
            and lower(btrim(ci.direct_manager)) = lower(central_poster_private.manager_name(actor))
            and lower(btrim(coalesce(ci.active::text, ''))) not in ('no', 'false', '0', 'לא')
        )
      )
  ),
  enriched as (
    select
      si.user_id,
      si.display_name,
      central_poster_private.ensure_instructor_code(si.user_id) as code,
      (
        select count(distinct ap.program)
        from public.activities a
        join active_programs ap
          on ap.gefen_number = a.gefen_number
         and ap.season = a.activity_season
        where a.activity_season = v_season
          and central_poster_private.activity_member(a, si.emp_id)
          and (actor.role::text = 'admin' or central_poster_private.can_manage_activity(a, actor))
      )::integer as course_count,
      (
        select count(distinct a.row_id)
        from public.activities a
        join active_programs ap
          on ap.gefen_number = a.gefen_number
         and ap.season = a.activity_season
        where a.activity_season = v_season
          and central_poster_private.activity_member(a, si.emp_id)
          and (actor.role::text = 'admin' or central_poster_private.can_manage_activity(a, actor))
      )::integer as activity_count
    from scoped_instructors si
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'userId', e.user_id,
      'name', e.display_name,
      'code', e.code,
      'courseCount', e.course_count,
      'activityCount', e.activity_count
    )
    order by e.display_name, e.user_id
  ), '[]'::jsonb)
  into v_instructors
  from enriched e;

  return jsonb_build_object(
    'role', actor.role::text,
    'season', v_season,
    'instructors', v_instructors
  );
end
$$;
revoke all on function public.poster_instructor_codes(text, jsonb) from public, anon, authenticated;
grant execute on function public.poster_instructor_codes(text, jsonb) to authenticated;

notify pgrst, 'reload schema';

