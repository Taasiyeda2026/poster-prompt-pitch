-- Active poster interfaces show only תשפ״ז / school_2027.
-- Historical activities and posters for other seasons stay in the database unchanged.
begin;

create or replace function central_poster_private.active_activity_season()
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select 'school_2027'::text;
$$;

revoke all on function central_poster_private.active_activity_season() from public, anon, authenticated;

-- Keep historical rows in public.activities / posters; only the live map changes.
delete from central_poster_private.program_activities
 where season is distinct from central_poster_private.active_activity_season();

insert into central_poster_private.program_activities (program, gefen_number, season) values
  ('spacetech', '57651', 'school_2027'),
  ('premium', '960', 'school_2027'),
  ('premium', '52279', 'school_2027'),
  ('portzot-derech', '67861', 'school_2027'),
  ('biomimicry-elementary', '6089', 'school_2027'),
  ('biomimicry-middle', '53828', 'school_2027'),
  ('artificial-intelligence', '9545', 'school_2027'),
  ('applied-ai', '53819', 'school_2027'),
  ('rokhim-olam', '46091', 'school_2027')
on conflict (gefen_number, season) do update
  set program = excluded.program;

create or replace function central_poster_private.activity_in_scope(a public.activities, program_slug text)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select a.activity_season = central_poster_private.active_activity_season()
    and exists (
      select 1
      from central_poster_private.program_activities m
      where m.program = program_slug
        and m.gefen_number = a.gefen_number
        and m.season = a.activity_season
    );
$$;

create or replace function central_poster_private.activity_info(a public.activities)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'id', a.row_id,
    'school', a.school,
    'grade', a.grade,
    'classGroup', a.class_group,
    'schoolId', a.school_id::text,
    'season', a.activity_season
  );
$$;

commit;
