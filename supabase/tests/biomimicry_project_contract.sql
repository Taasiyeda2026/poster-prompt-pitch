-- Run only in a disposable database seeded with dashboard_fixture.sql.
begin;
create function public.assert_bio(ok boolean, description text) returns void
language plpgsql as $$ begin
  if ok is distinct from true then raise exception '%', description; end if;
  raise notice 'PASS %', description;
end $$;

insert into public.activities(row_id,emp_id,school_id,school,gefen_number,activity_season)
values ('bio-test',101,1,'Synthetic School','6089','school_2027');
update central_poster_private.program_rollout set cloud_enabled=true, modules=(modules-'research'-'product') || '{"poster":true}'
where program='biomimicry-elementary';

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.central_poster('staff_create',jsonb_build_object('program','biomimicry-elementary',
  'activityId','bio-test','requestId','10000000-0000-4000-8000-000000000001',
  'ticket',repeat('a',64),'session',repeat('b',64),'participants','[]'::jsonb)) as poster \gset
select (:'poster'::jsonb)->>'id' as id, (:'poster'::jsonb)->>'code' as code \gset
select public.central_poster('entry_link', jsonb_build_object('program','biomimicry-elementary','id',:'id')) as entry \gset
select public.central_poster('staff_create',jsonb_build_object('program','biomimicry-elementary',
  'activityId','bio-test','requestId','10000000-0000-4000-8000-000000000002',
  'ticket',repeat('c',64),'session',repeat('d',64),'participants','[]'::jsonb))->>'id' as other \gset
select public.assert_bio(:'other' <> :'id' and (:'entry'::jsonb)->>'pin' ~ '^[0-9]{4}$','existing groups and short-link codes');

set local role anon;
select set_config('request.jwt.claim.sub','',true);
select jsonb_build_object('program','biomimicry-elementary','id',:'id','session',repeat('b',64),'module','research') as request \gset
select public.assert_bio(public.biomimicry_project_module('read',:'request')->>'error'='denied','migration leaves modules disabled');
select public.assert_bio(public.central_poster('resume_short',jsonb_build_object('program','biomimicry-elementary',
  'id',:'id','entryKey',(:'entry'::jsonb)->>'entryKey','code',(:'entry'::jsonb)->>'pin','session',repeat('e',64)))->>'id'=:'id',
  'short PIN plus active group link opens the same project');
select public.assert_bio(public.central_poster('resume',jsonb_build_object('program','biomimicry-elementary',
  'code',:'code','session',repeat('f',64)))->>'id'=:'id','six-digit code opens the same project');
select public.assert_bio(public.central_poster('save',:'request'::jsonb ||
  '{"revision":0,"state":{"values":{"poster-project":"Existing","legacy":"historical"},"media":{}}}') ->>'revision'='1','existing poster write');
select public.assert_bio(public.central_poster('submit',:'request'::jsonb || '{"revision":1}') ->>'submittedAt' is not null,'existing poster submission');

reset role;
update central_poster_private.program_rollout set modules=modules || '{"research":true,"product":true}'
where program='biomimicry-elementary';
update central_poster_private.posters
   set state=state || '{"modules":{"old-module":{"state":{"legacy":"keep"}}}}'
 where id=:'id'::uuid;

set local role anon;
select public.assert_bio(public.biomimicry_project_module('read',:'request')->>'revision'='0','unstarted module has revision zero');
select public.assert_bio(public.biomimicry_project_module('read',:'request'::jsonb || '{"module":"pitch"}')->>'error'='denied','module has individual rollout flag');
select public.assert_bio(public.biomimicry_project_module('read',:'request'::jsonb || '{"program":"premium"}')->>'error'='denied','other programs cannot use the API');
select public.assert_bio(public.biomimicry_project_module('read',:'request'::jsonb - 'session')->>'error'='denied','anonymous reads denied');
select public.assert_bio(public.biomimicry_project_module('read',:'request'::jsonb || jsonb_build_object('id',:'other'))->>'error'='denied','group data is isolated');
select public.assert_bio(public.biomimicry_project_module('save',:'request'::jsonb ||
  '{"revision":0,"status":"in_progress","state":{"answer":"מחקר"}}')->>'revision'='1','module creates independent revision');
select public.assert_bio(public.biomimicry_project_module('save',:'request'::jsonb ||
  '{"revision":0,"status":"in_progress","state":{"answer":"מחקר"}}')->>'revision'='1','retry after lost response is idempotent');
select public.assert_bio(public.biomimicry_project_module('save',:'request'::jsonb ||
  jsonb_build_object('session',repeat('e',64),'revision',0,'status','completed','state','{"answer":"stale"}'::jsonb))->>'error'='conflict',
  'independent stale client cannot overwrite current draft');
select public.assert_bio(public.biomimicry_project_module('save',:'request'::jsonb ||
  '{"module":"product","revision":0,"status":"in_progress","state":{"problem":"حاجة"}}')->>'revision'='1','editing product independently succeeds');
select public.central_poster('load',:'request') as restored \gset
select public.assert_bio((:'restored'::jsonb)->>'revision'='1' and (:'restored'::jsonb)->>'submittedAt' is not null
  and (:'restored'::jsonb)#>>'{state,values,legacy}'='historical'
  and (:'restored'::jsonb)#>>'{state,modules,old-module,state,legacy}'='keep',
  'module writes preserve poster revisions, submissions, and historical fields');
select public.assert_bio(public.central_poster('save',:'request'::jsonb || 
  '{"revision":1,"state":{"values":{"poster-project":"New name","legacy":"historical"},"media":{},"modules":{"research":{"state":{"answer":"stale editor"}}}}}')
  ->>'revision'='2','older poster editor can still save with a stale module snapshot');
select public.assert_bio(public.biomimicry_project_module('read',:'request')#>>'{state,answer}'='מחקר','poster editor preserves modules');
select public.central_poster_end_session('biomimicry-elementary',:'id'::uuid,repeat('b',64));
select public.assert_bio(public.biomimicry_project_module('read',:'request')->>'error'='denied','revoked sessions denied');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000103',true);
select public.assert_bio(public.biomimicry_project_module('read',:'request'::jsonb-'session')->>'error'='denied','another instructor cannot access this activity');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.assert_bio(public.biomimicry_project_module('save',(:'request'::jsonb-'session') ||
  '{"revision":1,"status":"completed","state":{"answer":"מחקר","staffFeedback":"משוב"}}')->>'revision'='2',
  'assigned instructor can edit and add feedback');
rollback;
