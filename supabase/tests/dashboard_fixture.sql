-- Run on a fresh, disposable PostgreSQL database only.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema extensions;
create schema auth;
create table auth.sessions(id uuid primary key, user_id uuid not null);
create function public.fixture_auth(actor text) returns text
language plpgsql security definer set search_path=pg_catalog as $$
begin
  perform set_config('request.jwt.claim.sub',actor,true);
  if actor = '' then
    perform set_config('request.jwt.claims','{}',true);
  else
    insert into auth.sessions(id,user_id) values(actor::uuid,actor::uuid) on conflict do nothing;
    perform set_config('request.jwt.claims',jsonb_build_object(
      'sub',actor,'session_id',actor,'iat',extract(epoch from clock_timestamp())::bigint)::text,true);
  end if;
  return actor;
end $$;
grant execute on function public.fixture_auth(text) to anon,authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant all on storage.objects to anon, authenticated;
create policy fixture_broad_storage on storage.objects for all using (true) with check (true);

create table public.users(user_id text primary key, emp_id text, auth_user_id uuid, role text, is_active boolean, full_name text, name text, username text, permissions jsonb default '{}'::jsonb);
create table public.activities(row_id text primary key, emp_id bigint, emp_id_2 text,
  school text, grade text, class_group text, gefen_number text, activity_manager text, activity_season text not null default 'school_2027', status text not null default 'פתוח');
create table public.contacts_instructors(emp_id bigint, direct_manager text, active text);
alter table public.activities enable row level security;
grant select on public.activities to anon, authenticated;
create policy activities_select_public on public.activities for select using (true);
insert into public.users(user_id, emp_id, auth_user_id, role, is_active) values
  ('primary', 101, '00000000-0000-0000-0000-000000000101', 'instructor', true),
  ('secondary', 102, '00000000-0000-0000-0000-000000000102', 'instructor', true),
  ('other', 103, '00000000-0000-0000-0000-000000000103', 'instructor', true),
  ('admin', null, '00000000-0000-0000-0000-000000000104', 'admin', true),
  ('inactive', 101, '00000000-0000-0000-0000-000000000105', 'instructor', false);
insert into public.activities(row_id, emp_id, emp_id_2, school, grade, class_group, gefen_number) values
  ('space', 101, '102', 'Test School', '4', '4A', '57651'),
  ('different', 103, null, 'Other School', '5', '5A', '57651'),
  ('other-program', 101, null, 'Test School', '4', '4B', '11111');
create table public.schools(id bigint primary key, school_name text);
insert into public.schools values (1, 'Synthetic School');
alter table public.activities add column school_id bigint references public.schools(id);
update public.activities set school_id = 1;
insert into public.activities(row_id, emp_id, school_id, school, gefen_number, activity_season) values
 ('premium-960', 101, 1, 'Synthetic School', '960', 'regular'),
 ('premium-52279', 101, 1, 'Synthetic School', '52279', 'school_2027');

-- Synthetic legacy SpaceTech tables exercise deletion compatibility against
-- the historical submissions foreign key without touching a live database.
create schema poster_private;
create table poster_private.posters (
  id uuid primary key,
  activity_id text not null references public.activities(row_id),
  code text not null,
  creation_id uuid not null,
  ticket_hash bytea not null,
  state jsonb not null,
  revision bigint not null default 0,
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  deleted_at timestamptz
);
create table poster_private.sessions (
  token_hash bytea primary key,
  poster_id uuid not null references poster_private.posters(id),
  expires_at timestamptz not null
);
create table poster_private.submissions (
  poster_id uuid not null references poster_private.posters(id),
  activity_id text not null references public.activities(row_id),
  school_id bigint,
  revision bigint not null,
  state jsonb not null,
  submitted_at timestamptz not null default now(),
  primary key (poster_id, revision)
);
