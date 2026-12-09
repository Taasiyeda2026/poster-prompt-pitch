-- Run after migrations in a disposable database with dashboard_fixture.sql.
begin;
create function public.bio_assert(ok boolean, description text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', description; end if;
  raise notice 'PASS %', description;
end $$;
insert into public.activities(row_id,emp_id,school_id,school,gefen_number,activity_season)
values ('bio-progress-test',101,1,'Synthetic School','6089','school_2027');
update central_poster_private.program_rollout set cloud_enabled=true,
  modules=modules || '{"poster":true,"research":true,"product":true}' where program='biomimicry-elementary';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.central_poster('staff_create',jsonb_build_object('program','biomimicry-elementary',
  'activityId','bio-progress-test','requestId','50000000-0000-4000-8000-000000000001',
  'ticket',repeat('3',64),'session',repeat('4',64),'participants','[]'::jsonb))->>'id' as id \gset
select jsonb_build_object('program','biomimicry-elementary','id',:'id','module','research','session',repeat('4',64)) as req \gset
select public.bio_assert((select a#>'{posters,0,moduleStatus}' from jsonb_array_elements(
  public.central_poster('manage','{"program":"biomimicry-elementary"}')->'activities') a where a->>'id'='bio-progress-test') =
  '{"poster":"not_started","research":"not_started","product":"not_started","prompt":"not_started","pitch":"not_started"}',
  'five statuses appear in the existing scoped management response');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.bio_assert(public.biomimicry_project_module('save',:'req'::jsonb ||
  '{"revision":0,"status":"completed","state":{"reason":"בדיקה"}}')->>'revision'='1','completed research persists');
select public.bio_assert(public.central_poster('manage','{"program":"biomimicry-elementary"}')->>'error'='denied',
  'student cannot read management progress');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000103',true);
select public.bio_assert(public.central_poster('manage','{"program":"biomimicry-elementary"}')->'activities'='[]',
  'instructor cannot see another instructor’s activity');
select public.bio_assert(public.biomimicry_project_module('read',:'req'::jsonb-'session')->>'error'='denied',
  'another instructor cannot read group answers');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.bio_assert(public.biomimicry_project_module('read',:'req'::jsonb-'session')#>>'{state,reason}'='בדיקה',
  'assigned instructor can review group answers');
select public.bio_assert((select a#>>'{posters,0,moduleStatus,research}' from jsonb_array_elements(
  public.central_poster('manage','{"program":"biomimicry-elementary"}')->'activities') a where a->>'id'='bio-progress-test')='completed',
  'management status reflects saved completion');
rollback;
