-- Proposed central tables and RPCs, adapted from SpaceTech.
begin;
create extension if not exists pgcrypto with schema extensions;
create schema central_poster_private;
revoke all on schema central_poster_private from public, anon, authenticated;

create table central_poster_private.program_activities (
  program text not null,
  gefen_number text not null,
  season text not null,
  primary key (gefen_number, season)
);
alter table central_poster_private.program_activities enable row level security;
insert into central_poster_private.program_activities values
  ('spacetech', '57651', 'school_2027'),
  ('premium', '960', 'school_2027'),
  ('premium', '52279', 'school_2027');

create table central_poster_private.instructor_codes (
  user_id text primary key,
  code text not null unique check (code ~ '^[0-9]{4}$')
);
create table central_poster_private.tickets (
  token_hash bytea primary key,
  program text not null,
  instructor_id text not null references central_poster_private.instructor_codes(user_id),
  expires_at timestamptz not null
);
create table central_poster_private.issued_codes (
  code text primary key check (code ~ '^[1-9][0-9]{5}$')
);
create table central_poster_private.posters (
  id uuid primary key default gen_random_uuid(),
  -- The server validates the live row at creation and on access. A foreign key
  -- here would change the Dashboard's existing activity deletion behavior.
  activity_id text not null,
  program text not null,
  code text not null unique check (code ~ '^[1-9][0-9]{5}$'),
  creation_id uuid not null unique,
  ticket_hash bytea not null unique,
  state jsonb not null,
  revision bigint not null default 0,
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  deleted_at timestamptz
);
create index on central_poster_private.posters(activity_id);
create table central_poster_private.sessions (
  token_hash bytea primary key,
  poster_id uuid not null references central_poster_private.posters(id),
  expires_at timestamptz not null
);
create table central_poster_private.attempts (
  action text,
  window_seconds integer,
  bucket bigint,
  used integer not null,
  primary key (action, window_seconds, bucket)
);

alter table central_poster_private.instructor_codes enable row level security;
alter table central_poster_private.tickets enable row level security;
alter table central_poster_private.issued_codes enable row level security;
alter table central_poster_private.posters enable row level security;
alter table central_poster_private.sessions enable row level security;
alter table central_poster_private.attempts enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('central-posters', 'central-posters', false, 8388608,
  array['image/png','image/jpeg','image/webp','image/gif','image/avif']);

-- Block inherited permissive Storage policies from granting direct browser access.
create policy central_posters_server_only on storage.objects as restrictive
for all to anon, authenticated
using (bucket_id is distinct from 'central-posters')
with check (bucket_id is distinct from 'central-posters');

create function central_poster_private.random_number(span integer) returns integer
language sql volatile set search_path = pg_catalog as $$
  select (('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % span)::integer
$$;

create function central_poster_private.admit(p_action text, p_seconds integer, p_limit integer)
returns boolean language plpgsql set search_path = pg_catalog as $$
declare
  current_bucket bigint := floor(extract(epoch from clock_timestamp()) / p_seconds);
  accepted integer;
begin
  insert into central_poster_private.attempts as counter values (p_action, p_seconds, current_bucket, 1)
  on conflict (action, window_seconds, bucket) do update set used = counter.used + 1
    where counter.used < p_limit
  returning used into accepted;
  return accepted is not null;
end
$$;

-- Serialize the check and any charge. A saturated failure bucket denies all
-- guesses before lookup, so it cannot become an oracle for valid codes.
create function central_poster_private.code_failure_budget(p_action text)
returns boolean language plpgsql set search_path = pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_action, 754492));
  return not exists (
    select 1 from central_poster_private.attempts a
    where a.action = p_action || ':failure'
      and a.bucket = floor(extract(epoch from clock_timestamp()) / a.window_seconds)
      and ((a.window_seconds = 60 and a.used >= 30) or
           (a.window_seconds = 86400 and a.used >= 500))
  );
end
$$;

create function central_poster_private.charge_code_failure(p_action text)
returns void language plpgsql set search_path = pg_catalog as $$
begin
  perform central_poster_private.admit(p_action || ':failure', 60, 30);
  perform central_poster_private.admit(p_action || ':failure', 86400, 500);
end
$$;

create function central_poster_private.activity_in_scope(a public.activities, program_slug text)
returns boolean language sql stable set search_path = pg_catalog as $$
  select exists (
    select 1 from central_poster_private.program_activities m where m.program = program_slug
      and m.gefen_number = a.gefen_number and m.season = a.activity_season
  )
$$;

create function central_poster_private.activity_member(p_activity public.activities, p_employee text)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select coalesce(nullif(btrim(p_employee), '') is not null and
    (p_activity.emp_id::text = btrim(p_employee) or btrim(p_activity.emp_id_2) = btrim(p_employee)), false)
$$;

-- Match Dashboard's feedback activity scope and manager workspace team roster.
create function central_poster_private.manager_name(p_user public.users) returns text
language sql stable set search_path = pg_catalog as $$
  select coalesce(nullif(btrim(p_user.full_name), ''), nullif(btrim(p_user.name), ''),
    nullif(btrim(p_user.username), ''))
$$;

create function central_poster_private.activity_manager_key(p_name text) returns text
language sql immutable set search_path = pg_catalog as $$
  select nullif(lower(regexp_replace(btrim(p_name), '[[:space:]]+', ' ', 'g')), '')
$$;

create function central_poster_private.can_manage_activity(p_activity public.activities, p_actor public.users)
returns boolean language sql stable set search_path = pg_catalog as $$
  select case p_actor.role::text
    when 'admin' then true
    when 'instructor' then central_poster_private.activity_member(p_activity, p_actor.emp_id::text)
    when 'activities_manager' then coalesce(
      central_poster_private.activity_manager_key(p_activity.activity_manager) =
        central_poster_private.activity_manager_key(central_poster_private.manager_name(p_actor))
      and not exists (
        select 1 from public.users u
        where u.is_active is true and u.role::text = 'activities_manager'
          and u.user_id is distinct from p_actor.user_id
          and central_poster_private.activity_manager_key(central_poster_private.manager_name(u)) =
            central_poster_private.activity_manager_key(central_poster_private.manager_name(p_actor))
      )
      and exists (
        select 1 from public.contacts_instructors ci
        where central_poster_private.activity_member(p_activity, ci.emp_id::text)
          and lower(btrim(ci.direct_manager)) = lower(central_poster_private.manager_name(p_actor))
          and lower(btrim(coalesce(ci.active::text, ''))) not in ('no', 'false', '0', 'לא')
      ), false)
    else false
  end
$$;

create function central_poster_private.token_hash(p_token text) returns bytea
language sql immutable set search_path = pg_catalog as $$
  select case when p_token ~ '^[0-9a-f]{64}$' then extensions.digest(p_token, 'sha256') end
$$;

create function central_poster_private.activity_info(a public.activities) returns jsonb
language sql stable set search_path = pg_catalog as $$
  select jsonb_build_object('id', a.row_id, 'school', a.school, 'grade', a.grade, 'classGroup', a.class_group)
$$;

create function central_poster_private.poster_info(p central_poster_private.posters) returns jsonb
language sql stable set search_path = pg_catalog as $$
  select jsonb_build_object('id', p.id, 'activityId', p.activity_id, 'code', p.code,
    'revision', p.revision, 'updatedAt', p.updated_at, 'archived', p.archived_at is not null,
    'deleted', p.deleted_at is not null)
$$;

-- Private metadata; browser roles can only use the scoped RPCs below.
create table central_poster_private.school_logos (
 program text not null,
 school_id bigint not null references public.schools(id),
 primary key(program, school_id),
 image_hash text not null check(image_hash ~ '^[0-9a-f]{64}$'),
 updated_at timestamptz not null default now(), updated_by text not null
);
create table central_poster_private.submissions (
 poster_id uuid not null references central_poster_private.posters(id),
 revision bigint not null,
 activity_id text not null references public.activities(row_id),
 school_id bigint not null references public.schools(id),
 state jsonb not null, submitted_at timestamptz not null default now(),
 primary key(poster_id,revision)
);
alter table central_poster_private.school_logos enable row level security;
alter table central_poster_private.submissions enable row level security;
revoke all on central_poster_private.school_logos,central_poster_private.submissions from public,anon,authenticated;
create or replace function central_poster_private.activity_info(a public.activities) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select jsonb_build_object('id',a.row_id,'school',a.school,'grade',a.grade,'classGroup',a.class_group,'schoolId',a.school_id::text)
$$;
create or replace function central_poster_private.poster_info(p central_poster_private.posters) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select jsonb_build_object('id',p.id,'activityId',p.activity_id,'code',p.code,
 'revision',p.revision,'updatedAt',p.updated_at,'archived',p.archived_at is not null,'deleted',p.deleted_at is not null,
 'schoolId',a.school_id::text,'schoolLogo',l.image_hash,
 'schoolDefault',coalesce(a.school,''),'classDefault',coalesce(nullif(a.class_group,''),a.grade,''),
 'submittedAt',(select s.submitted_at from central_poster_private.submissions s where s.poster_id=p.id and s.revision=p.revision))
 from public.activities a left join central_poster_private.school_logos l on l.school_id=a.school_id and l.program=p.program where a.row_id=p.activity_id
$$;
create function public.central_poster_school_logo(p_action text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.users; target_school_id bigint; image text; result jsonb;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>2048 then return jsonb_build_object('error','invalid');end if;
 select u.* into actor from public.users u where u.auth_user_id=auth.uid() and u.is_active is true
 and u.role::text in ('admin','activities_manager')
 and (select count(*) from public.users x where x.auth_user_id=auth.uid())=1;
 if actor.user_id is null then return jsonb_build_object('error','denied');end if;
 if p_action='list' then
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id::text,'name',s.school_name,'logo',l.image_hash) order by s.school_name),'[]') into result
 from public.schools s left join central_poster_private.school_logos l on l.school_id=s.id and l.program=p->>'program'
 where exists(select 1 from public.activities a where a.school_id=s.id and central_poster_private.activity_in_scope(a, p->>'program') and central_poster_private.can_manage_activity(a,actor));
 return jsonb_build_object('schools',result);
 end if;
 target_school_id:=(p->>'schoolId')::bigint;image:=p->>'hash';
 -- Never authorize by the display name supplied by a client.
 if target_school_id is null or not exists(select 1 from public.activities a where a.school_id=target_school_id and central_poster_private.activity_in_scope(a, p->>'program') and central_poster_private.can_manage_activity(a,actor)) then return jsonb_build_object('error','denied');end if;
 perform pg_advisory_xact_lock(hashtextextended('target_school_id-logo:'||target_school_id::text,91278));
 if p_action='remove' then delete from central_poster_private.school_logos where school_id=target_school_id and program=p->>'program';return jsonb_build_object('saved',true);end if;
 if image is null or image !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','invalid');end if;
 if p_action='media' then
 if p->>'mode'='read' and exists(select 1 from central_poster_private.school_logos l where l.school_id=target_school_id and l.program=p->>'program' and l.image_hash=image) then return jsonb_build_object('allowed',true);end if;
 if p->>'mode'='write' and central_poster_private.admit('target_school_id-logo:'||target_school_id::text,3600,30)
 and (select count(*) from storage.objects o where o.bucket_id='central-posters' and o.name like 'schools/'||(p->>'program')||'/'||target_school_id::text||'/%')<250 then return jsonb_build_object('allowed',true);end if;
 elsif p_action='set' then
 if not exists(select 1 from storage.objects o where o.bucket_id='central-posters' and o.name='schools/'||(p->>'program')||'/'||target_school_id::text||'/'||image) then return jsonb_build_object('error','invalid');end if;
 insert into central_poster_private.school_logos(program,school_id,image_hash,updated_by) values(p->>'program',target_school_id,image,actor.user_id::text)
 on conflict(program,school_id) do update set image_hash=excluded.image_hash,updated_at=now(),updated_by=excluded.updated_by;
 return jsonb_build_object('saved',true);
 end if;
 return jsonb_build_object('error','denied');
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('error','invalid');
end $$;
revoke all on function public.central_poster_school_logo(text,jsonb) from public;
grant execute on function public.central_poster_school_logo(text,jsonb) to authenticated;

CREATE OR REPLACE FUNCTION central_poster_private.has_global_poster_permission(p_actor public.users)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog
AS $$ select coalesce(p_actor.is_active is true and lower(btrim(p_actor.permissions->>'manage_all_posters')) in ('yes','true','1'),false) $$;
REVOKE ALL ON FUNCTION central_poster_private.has_global_poster_permission(public.users) FROM PUBLIC;

CREATE OR REPLACE FUNCTION central_poster_private.can_manage_activity(p_activity activities, p_actor users)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select (central_poster_private.has_global_poster_permission(p_actor) and central_poster_private.activity_in_scope(p_activity, 'spacetech')) or case p_actor.role::text
    when 'admin' then true
    when 'instructor' then central_poster_private.activity_member(p_activity, p_actor.emp_id::text)
    when 'activities_manager' then coalesce(
      central_poster_private.activity_manager_key(p_activity.activity_manager) =
        central_poster_private.activity_manager_key(central_poster_private.manager_name(p_actor))
      and not exists (
        select 1 from public.users u
        where u.is_active is true and u.role::text = 'activities_manager'
          and u.user_id is distinct from p_actor.user_id
          and central_poster_private.activity_manager_key(central_poster_private.manager_name(u)) =
            central_poster_private.activity_manager_key(central_poster_private.manager_name(p_actor))
      )
      and exists (
        select 1 from public.contacts_instructors ci
        where central_poster_private.activity_member(p_activity, ci.emp_id::text)
          and lower(btrim(ci.direct_manager)) = lower(central_poster_private.manager_name(p_actor))
          and lower(btrim(coalesce(ci.active::text, ''))) not in ('no', 'false', '0', 'לא')
      ), false)
    else false
  end
$function$
;
CREATE OR REPLACE FUNCTION public.central_poster(p_action text, p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  actor public.users;
  instructor public.users;
  activity public.activities;
  poster central_poster_private.posters;
  instructor_code text;
  generated_code text;
  ticket bytea := central_poster_private.token_hash(p->>'ticket');
  session_hash bytea := central_poster_private.token_hash(p->>'session');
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
      from central_poster_private.instructor_codes c join public.users u on u.user_id::text = c.user_id
      where c.code = p->>'code' and u.is_active is true and u.role::text = 'instructor';
    select coalesce(jsonb_agg(central_poster_private.activity_info(a) order by a.school, a.grade, a.class_group, a.row_id), '[]')
      into result from public.activities a
      where central_poster_private.activity_in_scope(a, p->>'program') and central_poster_private.activity_member(a, instructor.emp_id::text);
    if result = '[]'::jsonb then
      perform central_poster_private.charge_code_failure(p_action);
      return jsonb_build_object('error', 'code');
    end if;
    if not central_poster_private.admit(p_action || ':' || instructor.user_id::text, 60, 120)
      or not central_poster_private.admit(p_action || ':' || instructor.user_id::text, 86400, 2400) then
      return jsonb_build_object('error', 'rate_limit');
    end if;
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
    select a.* into activity from public.activities a
      where a.row_id = p->>'activityId' and central_poster_private.activity_in_scope(a, p->>'program')
        and central_poster_private.activity_member(a, instructor.emp_id::text);
    if not found then return jsonb_build_object('error', 'denied'); end if;
    select x.* into poster from central_poster_private.posters x where x.ticket_hash = ticket;
    if found then
      if poster.creation_id <> (p->>'requestId')::uuid or poster.activity_id <> activity.row_id or poster.program <> p->>'program'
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
          values (activity.row_id, p->>'program', generated_code, (p->>'requestId')::uuid, ticket, full_state)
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
    select x.* into poster from central_poster_private.posters x
      where x.code = p->>'code' and x.program = p->>'program' and x.deleted_at is null and x.archived_at is null
        and exists (select 1 from public.activities a where a.row_id = x.activity_id and central_poster_private.activity_in_scope(a, p->>'program'));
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
      perform pg_advisory_xact_lock(hashtextextended(actor.user_id::text, 94217));
      select c.code into instructor_code from central_poster_private.instructor_codes c where c.user_id = actor.user_id::text;
      if not found then
        for n in 1..40 loop
          insert into central_poster_private.instructor_codes values (
            actor.user_id::text, lpad(central_poster_private.random_number(10000)::text, 4, '0'))
            on conflict do nothing returning code into instructor_code;
          exit when found;
        end loop;
      end if;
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
$function$
;

revoke all on function public.central_poster(text,jsonb) from public;
grant execute on function public.central_poster(text,jsonb) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
