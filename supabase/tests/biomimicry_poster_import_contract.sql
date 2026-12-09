-- Use the disposable PostgreSQL dashboard fixture.
begin;
create function public.bio_import_assert(ok boolean, description text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', description; end if;
  raise notice 'PASS %', description;
end $$;
insert into public.activities(row_id,emp_id,school_id,school,gefen_number,activity_season)
values ('bio-import-test',101,1,'Synthetic School','6089','school_2027');
update central_poster_private.program_rollout set cloud_enabled=true,
  modules=modules || '{"poster":true,"pitch":true}' where program='biomimicry-elementary';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.central_poster('staff_create',jsonb_build_object('program','biomimicry-elementary',
  'activityId','bio-import-test','requestId','30000000-0000-4000-8000-000000000001',
  'ticket',repeat('3',64),'session',repeat('4',64),'participants','[]'::jsonb))->>'id' as id \gset
reset role;
insert into storage.objects(bucket_id,name)
select 'central-posters', :'id' || '/' || repeat(v,64) from unnest(array['a','b','c','d']) v;
update central_poster_private.posters set state=state || jsonb_build_object(
  'values','{"poster-project":"Existing","prototype":"legacy"}'::jsonb,
  'media', jsonb_build_object('main',repeat('d',64)),
  'modules',jsonb_build_object('prompt',jsonb_build_object('state',jsonb_build_object('images',
    jsonb_build_object('overview',repeat('a',64),'usage',repeat('b',64),'inspiration',repeat('c',64))))))
where id=:'id'::uuid;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select jsonb_build_object('program','biomimicry-elementary','id',:'id','session',repeat('4',64)) as params \gset
select public.bio_import_assert(
  public.biomimicry_poster_import((:'params'::jsonb-'session') || '{"values":{"problem":"Denied"}}')->>'error'='denied',
  'import requires an authorized group');
select public.bio_import_assert(public.biomimicry_poster_import(:'params'::jsonb ||
  '{"values":{"prototype":"forbidden"},"media":{}}')->>'error'='invalid','historical keys are protected');
select public.bio_import_assert(public.biomimicry_poster_import(:'params'::jsonb ||
  jsonb_build_object('values',jsonb_build_object('problem',repeat('X',71))))->>'error'='invalid','approved text limit enforced');
select public.bio_import_assert(public.biomimicry_poster_import(:'params'::jsonb ||
  jsonb_build_object('media',jsonb_build_object('two',repeat('b',64))))->>'error'='invalid','mechanism slot requires the mechanism image');
select public.biomimicry_poster_import(:'params'::jsonb || jsonb_build_object(
 'values','{"poster-project":"Replace","organism":"שממית","problem":"ניסוח התלמידים"}'::jsonb,
 'media',jsonb_build_object('main',repeat('a',64),'two',repeat('c',64)))) as imported \gset
select public.bio_import_assert((:'imported'::jsonb)->'applied' @> '["organism","problem","two"]'
  and (:'imported'::jsonb)->'kept' @> '["poster-project","main"]','only empty approved fields and slots are filled');
select public.bio_import_assert((:'imported'::jsonb)#>>'{values,poster-project}'='Existing'
  and (:'imported'::jsonb)#>>'{values,prototype}'='legacy'
  and (:'imported'::jsonb)#>>'{media,main}'=repeat('d',64),'existing text, legacy answers, and images survive');
select public.bio_import_assert(public.central_poster('load',:'params')#>>'{state,modules,prompt,state,images,usage}'=repeat('b',64),
 'unselected project images are kept');
select public.bio_import_assert(public.biomimicry_poster_import(:'params'::jsonb ||
  '{"values":{"problem":"Concurrent edit"}}')->>'revision'='1',
  'concurrent or retried imports do not overwrite or advance the poster revision');
rollback;
