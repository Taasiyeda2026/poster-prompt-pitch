-- Run only on the disposable synthetic PostgreSQL fixture after all migrations.
begin;
create or replace function public.fixture_assert(ok boolean, description text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', description; end if;
  raise notice 'PASS %', description;
end
$$;

insert into public.activities(row_id, emp_id, school_id, school, grade, class_group, gefen_number, activity_season)
values ('archive-test', 101, 1, 'Synthetic School', '4', '4A', '57651', 'school_2027'),
       ('empty-archive-test', 101, 1, 'Synthetic School', '4', '4B', '57651', 'school_2027');

insert into poster_private.posters(id, activity_id, code, creation_id, ticket_hash, state, revision)
values ('10000000-0000-4000-8000-000000000001', 'archive-test', '123456',
        '20000000-0000-4000-8000-000000000001', decode(repeat('11', 32), 'hex'),
        '{"values":{"poster-project":"Legacy poster","poster-students":"Student A"}}', 1);
insert into poster_private.sessions(token_hash, poster_id, expires_at)
values (decode(repeat('33', 32), 'hex'), '10000000-0000-4000-8000-000000000001', now() + interval '8 hours');
insert into poster_private.submissions(poster_id, activity_id, school_id, revision, state)
values ('10000000-0000-4000-8000-000000000001', 'archive-test', 1, 1,
        ('{"values":{"poster-project":"Legacy poster","poster-students":"Student A"},"media":{"main":"' || repeat('a', 64) || '"}}')::jsonb);

insert into central_poster_private.posters(id, activity_id, program, code, creation_id, ticket_hash, state, revision)
values ('30000000-0000-4000-8000-000000000001', 'archive-test', 'spacetech', '234567',
        '40000000-0000-4000-8000-000000000001', decode(repeat('22', 32), 'hex'),
        ('{"values":{"poster-project":"Central poster","poster-students":"Student B"},"media":{"main":"' || repeat('b', 64) || '"}}')::jsonb, 2);
insert into central_poster_private.sessions(token_hash, poster_id, expires_at)
values (decode(repeat('44', 32), 'hex'), '30000000-0000-4000-8000-000000000001', now() + interval '8 hours');
insert into central_poster_private.submissions(poster_id, revision, activity_id, school_id, state)
values ('30000000-0000-4000-8000-000000000001', 2, 'archive-test', 1,
        ('{"values":{"poster-project":"Central poster","poster-students":"Student B"},"media":{"main":"' || repeat('b', 64) || '"}}')::jsonb);

-- The Dashboard can physically delete the activity after the poster FKs are removed.
delete from public.activities where row_id = 'archive-test';
select public.fixture_assert(not exists (select 1 from public.activities where row_id = 'archive-test'),
  'activity deletion is not blocked by poster or submission references');
select public.fixture_assert((select count(*) from poster_private.submissions where activity_id = 'archive-test') = 1
  and (select count(*) from central_poster_private.submissions where activity_id = 'archive-test') = 1,
  'legacy and central submissions remain in the archive');
select public.fixture_assert((select archived_at is not null from poster_private.posters
  where id = '10000000-0000-4000-8000-000000000001')
  and (select archived_at is not null from central_poster_private.posters
  where id = '30000000-0000-4000-8000-000000000001'),
  'archived group posters cannot resume after deletion');
select public.fixture_assert((select count(*) from poster_private.sessions) = 0
  and (select count(*) from central_poster_private.sessions) = 0,
  'all group sessions are revoked before activity deletion');
do $$
declare rejected integer := 0;
begin
  begin
    insert into poster_private.posters(id, activity_id, code, creation_id, ticket_hash, state)
    values ('10000000-0000-4000-8000-000000000002', 'archive-test', '123457',
            '20000000-0000-4000-8000-000000000002', decode(repeat('55', 32), 'hex'), '{}'::jsonb);
  exception when foreign_key_violation then rejected := rejected + 1;
  end;
  begin
    insert into central_poster_private.posters(id, activity_id, program, code, creation_id, ticket_hash, state)
    values ('30000000-0000-4000-8000-000000000002', 'archive-test', 'spacetech', '234568',
            '40000000-0000-4000-8000-000000000002', decode(repeat('66', 32), 'hex'), '{}'::jsonb);
  exception when foreign_key_violation then rejected := rejected + 1;
  end;
  if rejected <> 2 then raise exception 'archived activities accepted new group posters'; end if;
end
$$;
select public.fixture_assert(true,
  'new group posters cannot be attached to a deleted activity');
select public.fixture_assert((select count(*) from poster_private.deleted_activity_archive
  where activity_id = 'archive-test') = 1,
  'deleted activity snapshot is retained only when poster data exists');
delete from public.activities where row_id = 'empty-archive-test';
select public.fixture_assert((select count(*) from poster_private.deleted_activity_archive
  where activity_id = 'empty-archive-test') = 0,
  'activities without posters are deleted without creating archive records');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000104', true);
select public.fixture_assert(
  jsonb_array_length(public.poster_activity_archive('list', '{}'::jsonb)->'activities') = 1,
  'system administrator can list deleted activities');
select public.fixture_assert(
  public.poster_activity_archive('list', '{}'::jsonb)::text not like '%123456%'
  and public.poster_activity_archive('list', '{}'::jsonb)::text not like '%234567%'
  and public.poster_activity_archive('list', '{}'::jsonb)::text not like '%ticket_hash%',
  'archive list never exposes group codes or ticket hashes');
select public.fixture_assert(
  public.poster_activity_archive('load', '{"activityId":"archive-test","sourceSystem":"central","program":"spacetech","posterId":"30000000-0000-4000-8000-000000000001"}')->'poster'->>'archived' = 'true',
  'administrator can load archived poster content');
select public.fixture_assert(
  (public.poster_activity_archive('media', jsonb_build_object(
    'activityId', 'archive-test', 'sourceSystem', 'central', 'program', 'spacetech',
    'posterId', '30000000-0000-4000-8000-000000000001', 'hash', repeat('b', 64)
  ))->>'allowed')::boolean,
  'archive media is authorized only when referenced by the archived poster');
select public.fixture_assert(
  public.poster_activity_archive('media', jsonb_build_object(
    'activityId', 'archive-test', 'sourceSystem', 'central', 'program', 'spacetech',
    'posterId', '30000000-0000-4000-8000-000000000001', 'hash', repeat('c', 64)
  ))->>'allowed' = 'false',
  'archive media rejects hashes absent from the saved poster');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
select public.fixture_assert(public.poster_activity_archive('list', '{}'::jsonb)->>'error' = 'denied',
  'instructors cannot access the administrator archive');
reset role;
update public.users set is_active = false
where auth_user_id = '00000000-0000-0000-0000-000000000104';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000104', true);
select public.fixture_assert(public.poster_activity_archive('list', '{}'::jsonb)->>'error' = 'denied',
  'administrator deactivation immediately revokes archive access with the same JWT');
select public.fixture_assert(public.poster_activity_archive('load',
  '{"activityId":"archive-test","sourceSystem":"central","program":"spacetech","posterId":"30000000-0000-4000-8000-000000000001"}')->>'error' = 'denied',
  'administrator deactivation immediately blocks archived content');
reset role;
select public.fixture_assert(not has_function_privilege('anon', 'public.poster_activity_archive(text,jsonb)', 'EXECUTE'),
  'anonymous users cannot call the archive RPC');
rollback;
