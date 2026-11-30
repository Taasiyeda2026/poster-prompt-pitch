begin;

create schema if not exists poster_private;
revoke all on schema poster_private from public, anon, authenticated;

-- The row id is deliberately retained without a foreign key so poster history
-- survives a physical Dashboard activity deletion.
create table if not exists poster_private.deleted_activity_archive (
  activity_id text primary key,
  deleted_at timestamptz not null,
  activity_snapshot jsonb not null
);
alter table poster_private.deleted_activity_archive enable row level security;
revoke all on poster_private.deleted_activity_archive from public, anon, authenticated;

create or replace function poster_private.activity_archive_groups(p_activity_id text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  target_schema text;
  program_expr text;
  source_expr text;
  submitted_expr text;
  query_text text;
  result jsonb := '[]'::jsonb;
  part jsonb;
begin
  foreach target_schema in array array['poster_private', 'central_poster_private'] loop
    if to_regclass(format('%I.posters', target_schema)) is null then
      continue;
    end if;

    if target_schema = 'poster_private' then
      program_expr := quote_literal('spacetech');
      source_expr := quote_literal('spacetech');
    else
      program_expr := 'p.program';
      source_expr := quote_literal('central');
    end if;

    if to_regclass(format('%I.submissions', target_schema)) is not null then
      submitted_expr := format(
        '(select max(s.submitted_at) from %I.submissions s where s.poster_id = p.id)',
        target_schema
      );
    else
      submitted_expr := 'null::timestamptz';
    end if;

    query_text := format(
      'select coalesce(jsonb_agg(jsonb_build_object(
         ''id'', p.id::text,
         ''sourceSystem'', %s,
         ''program'', %s,
         ''title'', p.state #>> ''{values,poster-project}'',
         ''participants'', p.state #>> ''{values,poster-students}'',
         ''updatedAt'', p.updated_at,
         ''submittedAt'', %s
       ) order by p.updated_at desc), ''[]''::jsonb)
       from %I.posters p where p.activity_id = $1',
      source_expr, program_expr, submitted_expr, target_schema
    );
    execute query_text into part using p_activity_id;
    result := result || coalesce(part, '[]'::jsonb);
  end loop;
  return result;
end
$$;
revoke all on function poster_private.activity_archive_groups(text) from public, anon, authenticated;

create or replace function poster_private.guard_activity_bound_poster()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  target_activity_id text := to_jsonb(new)->>'activity_id';
begin
  if target_activity_id is null then
    raise exception 'Poster activity is required' using errcode = '23503';
  end if;
  perform 1 from public.activities a
    where a.row_id = target_activity_id
    for key share;
  if not found then
    raise exception 'Poster activity no longer exists' using errcode = '23503';
  end if;
  return new;
end
$$;
revoke all on function poster_private.guard_activity_bound_poster() from public, anon, authenticated;

create or replace function poster_private.capture_deleted_activity()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  activity_row jsonb := to_jsonb(old);
  target_activity_id text := to_jsonb(old)->>'row_id';
  target_school_id text := to_jsonb(old)->>'school_id';
  school_name text;
  authority_name text;
  has_posters boolean := false;
  target_schema text;
  snapshot jsonb;
begin
  if target_activity_id is null then
    return old;
  end if;

  foreach target_schema in array array['poster_private', 'central_poster_private'] loop
    if to_regclass(format('%I.posters', target_schema)) is null then
      continue;
    end if;
    execute format(
      'select exists(select 1 from %I.posters where activity_id = $1)',
      target_schema
    ) into has_posters using target_activity_id;
    exit when has_posters;
  end loop;
  if not has_posters then
    return old;
  end if;

  if target_school_id ~ '^[0-9]+$' and to_regclass('public.schools') is not null then
    execute
      'select coalesce(to_jsonb(s)->>''school_name'', to_jsonb(s)->>''name''),
              coalesce(to_jsonb(s)->>''authority'', to_jsonb(s)->>''municipality'',
                       to_jsonb(s)->>''city'', to_jsonb(s)->>''district'',
                       to_jsonb(s)->>''local_authority'')
         from public.schools s where s.id = $1'
      into school_name, authority_name
      using target_school_id::bigint;
  end if;

  snapshot := jsonb_strip_nulls(jsonb_build_object(
    'activityId', target_activity_id,
    'gefenNumber', activity_row->'gefen_number',
    'season', coalesce(activity_row->'activity_season', activity_row->'season'),
    'schoolId', activity_row->'school_id',
    'school', coalesce(activity_row->>'school', school_name),
    'authority', coalesce(
      activity_row->>'authority',
      activity_row->>'municipality',
      activity_row->>'city',
      activity_row->>'district',
      authority_name
    ),
    'grade', activity_row->'grade',
    'classGroup', activity_row->'class_group',
    'activityName', coalesce(
      activity_row->'activity_name',
      activity_row->'name',
      activity_row->'title'
    )
  ));

  insert into poster_private.deleted_activity_archive(activity_id, deleted_at, activity_snapshot)
  values (target_activity_id, clock_timestamp(), snapshot)
  on conflict (activity_id) do nothing;

  -- Preserve all poster rows and snapshots, while disabling group codes and
  -- revoking existing sessions before the activity row disappears.
  foreach target_schema in array array['poster_private', 'central_poster_private'] loop
    if to_regclass(format('%I.posters', target_schema)) is null then
      continue;
    end if;
    execute format(
      'update %I.posters set archived_at = coalesce(archived_at, clock_timestamp())
       where activity_id = $1',
      target_schema
    ) using target_activity_id;
    if to_regclass(format('%I.sessions', target_schema)) is not null then
      execute format(
        'delete from %I.sessions s using %I.posters p
          where p.id = s.poster_id and p.activity_id = $1',
        target_schema, target_schema
      ) using target_activity_id;
    end if;
  end loop;
  return old;
end
$$;
revoke all on function poster_private.capture_deleted_activity() from public, anon, authenticated;

do $$
declare
  target record;
begin
  for target in
    select * from (values
      ('poster_private', 'posters'),
      ('poster_private', 'submissions'),
      ('central_poster_private', 'posters'),
      ('central_poster_private', 'submissions')
    ) as t(schema_name, table_name)
  loop
    if to_regclass(format('%I.%I', target.schema_name, target.table_name)) is null then
      continue;
    end if;
    if exists (
      select 1 from pg_attribute a
      where a.attrelid = to_regclass(format('%I.%I', target.schema_name, target.table_name))
        and a.attname = 'activity_id' and a.attnum > 0 and not a.attisdropped
    ) then
      execute format(
        'drop trigger if exists guard_activity_bound_poster on %I.%I',
        target.schema_name, target.table_name
      );
      execute format(
        'create trigger guard_activity_bound_poster
         before insert or update of activity_id on %I.%I
         for each row execute function poster_private.guard_activity_bound_poster()',
        target.schema_name, target.table_name
      );
    end if;
  end loop;

  -- Remove only poster-schema foreign keys to activities. The activity id
  -- column remains unchanged in every poster and submission row.
  for target in
    select n.nspname as schema_name, r.relname as table_name, c.conname
      from pg_constraint c
      join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
     where c.contype = 'f'
       and c.confrelid = 'public.activities'::regclass
       and n.nspname in ('poster_private', 'central_poster_private')
  loop
    execute format(
      'alter table %I.%I drop constraint %I',
      target.schema_name, target.table_name, target.conname
    );
  end loop;
end
$$;

drop trigger if exists capture_deleted_activity_posters on public.activities;
create trigger capture_deleted_activity_posters
before delete on public.activities
for each row execute function poster_private.capture_deleted_activity();

create or replace function public.poster_activity_archive(
  p_action text,
  p jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  matching_users integer;
  archive_admin boolean;
  requested_activity_id text;
  source_system text;
  target_schema text;
  poster_id text;
  program_slug text;
  school_id text;
  archive_row jsonb;
  poster_row jsonb;
  submission_row jsonb;
  poster_state jsonb;
  revision_value bigint;
  submitted_at timestamptz;
  school_logo_hash text;
  requested_hash text;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 4096 then
    return jsonb_build_object('error', 'invalid');
  end if;

  select count(*),
         coalesce(bool_or(
           u.is_active is true and (
             u.role::text = 'admin' or
             lower(btrim(coalesce(u.permissions->>'manage_all_posters', ''))) in ('yes', 'true', '1')
           )
         ), false)
    into matching_users, archive_admin
    from public.users u
   where u.auth_user_id = auth.uid();
  if matching_users <> 1 or archive_admin is not true then
    return jsonb_build_object('error', 'denied');
  end if;

  if p_action = 'list' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'activityId', a.activity_id,
      'deletedAt', a.deleted_at,
      'snapshot', a.activity_snapshot,
      'groups', poster_private.activity_archive_groups(a.activity_id)
    ) order by a.deleted_at desc), '[]'::jsonb)
      into archive_row
      from poster_private.deleted_activity_archive a;
    return jsonb_build_object('activities', archive_row);
  end if;

  requested_activity_id := nullif(p->>'activityId', '');
  source_system := p->>'sourceSystem';
  poster_id := p->>'posterId';
  requested_hash := p->>'hash';
  if requested_activity_id is null or source_system is null or source_system not in ('spacetech', 'central')
     or poster_id is null
     or poster_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('error', 'invalid');
  end if;

  select jsonb_build_object('activityId', a.activity_id, 'snapshot', a.activity_snapshot)
    into archive_row
    from poster_private.deleted_activity_archive a
   where a.activity_id = requested_activity_id;
  if archive_row is null then
    return jsonb_build_object('error', 'denied');
  end if;

  target_schema := case source_system
    when 'spacetech' then 'poster_private'
    else 'central_poster_private'
  end;
  if to_regclass(format('%I.posters', target_schema)) is null then
    return jsonb_build_object('error', 'denied');
  end if;
  execute format(
    'select to_jsonb(x) - array[''code'', ''creation_id'', ''ticket_hash'']
       from %I.posters x
      where x.id::text = $1 and x.activity_id = $2',
    target_schema
  ) into poster_row using poster_id, requested_activity_id;
  if poster_row is null then
    return jsonb_build_object('error', 'denied');
  end if;

  program_slug := case source_system
    when 'spacetech' then 'spacetech'
    else poster_row->>'program'
  end;
  if source_system = 'central' and nullif(p->>'program', '') is distinct from program_slug then
    return jsonb_build_object('error', 'denied');
  end if;
  poster_state := poster_row->'state';
  revision_value := coalesce(nullif(poster_row->>'revision', '')::bigint, 0);
  school_id := coalesce(
    archive_row->'snapshot'->>'schoolId',
    archive_row->'snapshot'->>'school_id'
  );

  if to_regclass(format('%I.submissions', target_schema)) is not null then
    execute format(
      'select to_jsonb(s) from %I.submissions s
        where s.poster_id::text = $1
        order by s.submitted_at desc, s.revision desc limit 1',
      target_schema
    ) into submission_row using poster_id;
    if submission_row is not null then
      poster_state := submission_row->'state';
      revision_value := coalesce(nullif(submission_row->>'revision', '')::bigint, revision_value);
      submitted_at := nullif(submission_row->>'submitted_at', '')::timestamptz;
      school_id := coalesce(school_id, submission_row->>'school_id');
    end if;
  end if;

  if p_action = 'load' then
    if to_regclass(format('%I.school_logos', target_schema)) is not null
       and school_id ~ '^[0-9]+$' then
      if source_system = 'central' then
        execute
          'select l.image_hash from central_poster_private.school_logos l
            where l.program = $1 and l.school_id = $2::bigint'
          into school_logo_hash using program_slug, school_id;
      else
        execute
          'select l.image_hash from poster_private.school_logos l
            where l.school_id = $1::bigint'
          into school_logo_hash using school_id;
      end if;
    end if;
    return jsonb_build_object(
      'activity', archive_row->'snapshot',
      'poster', jsonb_build_object(
        'id', poster_id,
        'activityId', requested_activity_id,
        'program', program_slug,
        'sourceSystem', source_system,
        'state', coalesce(poster_state, '{}'::jsonb),
        'revision', revision_value,
        'updatedAt', poster_row->'updated_at',
        'submittedAt', submitted_at,
        'schoolId', school_id,
        'schoolDefault', archive_row->'snapshot'->>'school',
        'classDefault', coalesce(
          archive_row->'snapshot'->>'classGroup',
          archive_row->'snapshot'->>'grade'
        ),
        'schoolLogo', school_logo_hash,
        'archived', true,
        'deleted', false
      )
    );
  end if;

  if p_action = 'media' then
    if requested_hash is null or requested_hash !~ '^[0-9a-f]{64}$' then
      return jsonb_build_object('error', 'invalid');
    end if;
    if p->>'schoolId' is not null then
      if nullif(p->>'schoolId', '') is distinct from school_id
         or to_regclass(format('%I.school_logos', target_schema)) is null then
        return jsonb_build_object('error', 'denied');
      end if;
      if source_system = 'central' then
        execute
          'select exists(select 1 from central_poster_private.school_logos l
            where l.program = $1 and l.school_id = $2::bigint and l.image_hash = $3)'
          into archive_admin using program_slug, school_id, requested_hash;
      else
        execute
          'select exists(select 1 from poster_private.school_logos l
            where l.school_id = $1::bigint and l.image_hash = $2)'
          into archive_admin using school_id, requested_hash;
      end if;
    else
      select exists (
        select 1 from jsonb_each_text(
          case when jsonb_typeof(poster_state->'media') = 'object'
               then poster_state->'media' else '{}'::jsonb end
        ) m where m.value = requested_hash
      ) into archive_admin;
    end if;
    return jsonb_build_object('allowed', archive_admin is true);
  end if;

  return jsonb_build_object('error', 'invalid');
exception
  when invalid_text_representation or numeric_value_out_of_range then
    return jsonb_build_object('error', 'invalid');
end
$$;

revoke all on function public.poster_activity_archive(text, jsonb) from public, anon;
grant execute on function public.poster_activity_archive(text, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
