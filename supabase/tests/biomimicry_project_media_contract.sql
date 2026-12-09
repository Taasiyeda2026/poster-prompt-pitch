-- Use the disposable PostgreSQL dashboard fixture.
begin;
create function public.bio_media_assert(ok boolean, description text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', description; end if;
  raise notice 'PASS %', description;
end $$;
insert into public.activities(row_id,emp_id,school_id,school,gefen_number,activity_season)
values ('bio-media-test',101,1,'Synthetic School','6089','school_2027');
update central_poster_private.program_rollout set cloud_enabled=true, modules=modules || '{"poster":true,"prompt":true}'
where program='biomimicry-elementary';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.central_poster('staff_create',jsonb_build_object('program','biomimicry-elementary',
  'activityId','bio-media-test','requestId','20000000-0000-4000-8000-000000000001',
  'ticket',repeat('1',64),'session',repeat('2',64),'participants','[]'::jsonb))->>'id' as id \gset
reset role;
insert into storage.objects(bucket_id,name)
select 'central-posters', :'id' || '/' || repeat(v,64) from unnest(array['a','b','c','d']) v;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select jsonb_build_object('program','biomimicry-elementary','id',:'id','session',repeat('2',64),'module','prompt') as params \gset
select public.bio_media_assert(public.biomimicry_project_media('media',:'params'::jsonb ||
  jsonb_build_object('hash',repeat('a',64),'mode','write'))->>'allowed'='true','existing private upload policy');
select jsonb_build_object('overview',repeat('a',64),'usage',repeat('b',64),'inspiration',repeat('c',64)) as valid_images \gset
select public.bio_media_assert(public.biomimicry_project_module('save',:'params'::jsonb ||
  jsonb_build_object('revision',0,'status','in_progress','state',jsonb_build_object('images',:'valid_images'::jsonb,
  'imageHistory',jsonb_build_array(jsonb_build_object('slot','overview','hash',repeat('d',64))))))->>'revision'='1','separate three selected images and one historical image');
select public.bio_media_assert(public.biomimicry_project_media('media',:'params'::jsonb ||
  jsonb_build_object('hash',repeat('d',64),'mode','read'))->>'allowed'='true','historical render authorized');
select public.bio_media_assert(public.biomimicry_project_media('media',(:'params'::jsonb-'session') ||
  jsonb_build_object('hash',repeat('a',64),'mode','read'))->>'error'='denied','project references require authorized session');
select public.bio_media_assert(public.biomimicry_project_module('save',:'params'::jsonb ||
  jsonb_build_object('revision',1,'status','in_progress','state',jsonb_build_object('images',
  jsonb_build_object('overview',repeat('e',64)))))->>'error'='invalid','cannot attach missing or foreign group file');
select public.bio_media_assert(public.central_poster('load',:'params'::jsonb)#>'{state,media}' is null,
  'project media never fills poster slots');
rollback;
