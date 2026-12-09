-- Use the disposable PostgreSQL dashboard fixture.
begin;
create function public.bio_staff_assert(ok boolean, description text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', description; end if;
  raise notice 'PASS %', description;
end $$;
insert into public.activities(row_id,emp_id,school_id,school,gefen_number,activity_season)
values ('bio-staff-test',101,1,'Synthetic School','6089','school_2027');
update central_poster_private.program_rollout set cloud_enabled=true,
  modules=modules || '{"poster":true,"research":true,"product":true,"prompt":true,"pitch":true}'
where program='biomimicry-elementary';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.central_poster('staff_create',jsonb_build_object('program','biomimicry-elementary',
  'activityId','bio-staff-test','requestId','40000000-0000-4000-8000-000000000001',
  'ticket',repeat('3',64),'session',repeat('4',64),'participants','[]'::jsonb))->>'id' as id \gset
select jsonb_build_object('program','biomimicry-elementary','id',:'id','module','research') as request \gset
select public.bio_staff_assert(public.biomimicry_project_feedback('save',:'request'::jsonb ||
  '{"revision":0,"text":"משוב ראשון"}')->>'revision'='1','assigned instructor can add feedback');
select public.bio_staff_assert(public.biomimicry_project_feedback('save',:'request'::jsonb ||
  '{"revision":0,"text":"משוב ישן"}')->>'error'='conflict','concurrent staff feedback is protected');
select public.bio_staff_assert((select a#>'{posters,0,moduleStatus}' from
    jsonb_array_elements(public.central_poster('manage','{"program":"biomimicry-elementary"}')->'activities') a
    where a->>'id'='bio-staff-test') =
  '{"poster":"not_started","research":"not_started","product":"not_started","prompt":"not_started","pitch":"not_started"}',
  'existing management response exposes five scoped statuses');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000103',true);
select public.bio_staff_assert(public.central_poster('manage','{"program":"biomimicry-elementary"}')
  ->'activities'='[]','another instructor cannot see the activity');
select public.bio_staff_assert(public.biomimicry_project_feedback('save',:'request'::jsonb ||
  jsonb_build_object('revision',1,'text','spoof','session',repeat('4',64)))->>'error'='denied',
  'group session does not confer instructor feedback permission');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.bio_staff_assert(not has_function_privilege('public.biomimicry_project_feedback(text,jsonb)','EXECUTE'),
  'students cannot call the staff feedback RPC');
select public.bio_staff_assert(public.biomimicry_project_module('save',:'request'::jsonb ||
  jsonb_build_object('revision',0,'status','completed','session',repeat('4',64),'state','{"answer":"תשובה"}'::jsonb))->>'revision'='1',
  'student can complete a module without overwriting instructor feedback');
select public.bio_staff_assert(public.biomimicry_project_module('read',:'request'::jsonb ||
  jsonb_build_object('session',repeat('4',64)))#>>'{feedback,text}'='משוב ראשון','student reads the preserved feedback');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.bio_staff_assert((select a#>>'{posters,0,moduleStatus,research}' from
   jsonb_array_elements(public.central_poster('manage','{"program":"biomimicry-elementary"}')->'activities') a
   where a->>'id'='bio-staff-test')='completed','completed status reaches the existing dashboard-linked management');
rollback;
