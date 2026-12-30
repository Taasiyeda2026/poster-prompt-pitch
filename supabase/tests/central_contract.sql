-- Disposable SQL fixture. The transaction rolls back all test writes.
begin;
-- Exercise the candidate programs inside this rolled-back fixture.
update central_poster_private.program_rollout set cloud_enabled = true where program in ('spacetech', 'premium');
create function public.fixture_assert(ok boolean, description text) returns void
language plpgsql as $$ begin
  if ok is distinct from true then raise exception '%', description; end if;
  raise notice 'PASS %', description;
end $$;

insert into public.users(user_id, auth_user_id, role, is_active, full_name, permissions) values
 ('manager','00000000-0000-0000-0000-000000000106','activities_manager',true,'Synthetic Manager','{}'),
 ('global','00000000-0000-0000-0000-000000000107','business_development_manager',true,'Synthetic Global','{"manage_all_posters":"yes"}');
insert into public.contacts_instructors values (101,'Synthetic Manager','yes');
update public.activities set activity_manager = 'Synthetic Manager' where row_id in ('space','premium-52279');
-- A self-assignment replaces only the subordinate requirement.
do $test$
declare
  actor public.users;
  activity public.activities;
begin
  select * into strict actor from public.users where user_id='manager';
  actor.emp_id := '1500';
  select * into strict activity from public.activities where row_id='premium-52279';
  activity.emp_id := 1500;
  activity.emp_id_2 := null;
  perform public.fixture_assert(central_poster_private.can_manage_activity(activity, actor), 'manager teaches first');
  activity.emp_id := 999;
  activity.emp_id_2 := '1500';
  perform public.fixture_assert(central_poster_private.can_manage_activity(activity, actor), 'manager teaches second');
  activity.activity_manager := 'Different Manager';
  perform public.fixture_assert(not central_poster_private.can_manage_activity(activity, actor), 'self assignment requires manager match');
  activity.activity_manager := 'Synthetic Manager';
  activity.emp_id_2 := null;
  perform public.fixture_assert(not central_poster_private.can_manage_activity(activity, actor), 'unrelated instructor denied');
end
$test$;
insert into public.activities(row_id,emp_id,school_id,school,gefen_number,activity_season)
values ('future',101,1,'Synthetic School','960','school_2028');

insert into storage.objects values
 ('central-posters','schools/spacetech/1/' || repeat('a',64)),
 ('central-posters','schools/premium/1/' || repeat('b',64));
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.central_poster('manage','{"program":"spacetech"}')->>'code' as instructor_code \gset
select public.fixture_assert(:'instructor_code' ~ '^[0-9]{4}$','instructor code allocated through Dashboard identity');
select public.fixture_assert(
  (select array_agg(a->>'id' order by a->>'id') from jsonb_array_elements(public.central_poster('manage','{"program":"premium"}')->'activities') a)
  = array['premium-52279','premium-960'],'both Premium numbers stay on school_2027 / תשפ״ז');
select public.fixture_assert((public.central_poster('manage','{"program":"spacetech"}')->'activities'->0->>'id')='space'
  and jsonb_array_length(public.central_poster('manage','{"program":"spacetech"}')->'activities')=1,'SpaceTech avoids unrelated activities');
select public.fixture_assert(public.central_poster_school_logo('list','{"program":"spacetech"}')->>'error'='denied','instructor cannot administer logos');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000103',true);
select public.fixture_assert(
  (select array_agg(a->>'id' order by a->>'id') from jsonb_array_elements(public.central_poster('manage','{"program":"spacetech"}')->'activities') a)
  = array['different'], 'second instructor sees only their own SpaceTech activity');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000106',true);
select public.fixture_assert((public.central_poster('manage','{"program":"premium"}')->'activities'->0->>'id')='premium-52279'
  and jsonb_array_length(public.central_poster('manage','{"program":"premium"}')->'activities')=1,'manager sees jointly assigned activities only');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000107',true);
select public.fixture_assert(jsonb_array_length(public.central_poster('manage','{"program":"premium"}')->'activities')=0
  and jsonb_array_length(public.central_poster('manage','{"program":"spacetech"}')->'activities')=2,'legacy global permission stays in SpaceTech');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000105',true);
select public.fixture_assert(public.central_poster('manage','{"program":"spacetech"}')->>'error'='denied','inactive accounts rejected');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000104',true);
select public.fixture_assert((public.central_poster_school_logo('set',jsonb_build_object('program','spacetech','schoolId','1','hash',repeat('a',64)))->>'saved')::boolean,
  'staff can attach uploaded logo using the program namespace');
select public.fixture_assert(public.central_poster_school_logo('set',jsonb_build_object('program','premium','schoolId','1','hash',repeat('a',64)))->>'error'='invalid',
  'same school cannot attach another program logo');

set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.fixture_assert(not has_schema_privilege('central_poster_private','usage')
  and (select count(*) from storage.objects where bucket_id='central-posters')=0,'private schema and restrictive bucket RLS');
select public.fixture_assert(public.central_poster('manage','{"program":"premium"}')->>'error'='denied','anonymous management denied');
select public.fixture_assert(jsonb_array_length(public.central_poster('activities',jsonb_build_object('program','spacetech','code',:'instructor_code','ticket',repeat('1',64)))->'activities')=1,'instructor code yields scoped creation ticket');
select public.fixture_assert(public.central_poster('create',jsonb_build_object('program','premium','activityId','premium-960','requestId','00000000-0000-0000-0000-000000000201','ticket',repeat('1',64),'session',repeat('2',64),'participants','[]'::jsonb))->>'error'='code','creation ticket cannot cross programs');
select public.central_poster('create',jsonb_build_object('program','spacetech','activityId','space','requestId','00000000-0000-0000-0000-000000000201','ticket',repeat('1',64),'session',repeat('2',64),'participants','[]'::jsonb)) as poster \gset
select (:'poster'::jsonb)->>'id' as poster_id, (:'poster'::jsonb)->>'code' as group_code \gset
select public.fixture_assert(public.central_poster('create',jsonb_build_object('program','spacetech','activityId','space','requestId','00000000-0000-0000-0000-000000000201','ticket',repeat('1',64),'session',repeat('2',64),'participants','[]'::jsonb))->>'id'=:'poster_id','retry creates one group poster');
select public.fixture_assert(public.central_poster('resume',jsonb_build_object('program','premium','code',:'group_code','session',repeat('3',64)))->>'error'='code','student code cannot cross programs');
select public.fixture_assert(public.central_poster('load',jsonb_build_object('program','premium','id',:'poster_id','session',repeat('2',64)))->>'error'='denied','student session cannot cross programs');
select public.fixture_assert(public.central_poster_check_access(jsonb_build_object('program','spacetech','id',:'poster_id', 'session',repeat('2',64))) = '{"ok":true}'::jsonb, 'access probe: no state or recovery keys');
select public.fixture_assert(public.central_poster_check_access(jsonb_build_object('program','premium','id',:'poster_id', 'session',repeat('2',64))) = '{"error":"denied"}'::jsonb, 'access probe: cross program session');
select public.fixture_assert(public.central_poster('load',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('3',64)))->>'error'='denied','invalid student session rejected');
select public.fixture_assert(public.central_poster_check_access(jsonb_build_object('program','spacetech','id',:'poster_id', 'session',repeat('3',64))) = '{"error":"denied"}'::jsonb, 'access probe: invalid student session');
select public.fixture_assert(public.central_poster('resume',jsonb_build_object('program','spacetech','code',:'group_code','session',repeat('3',64)))->>'id'=:'poster_id','valid code resumes student work');
select public.fixture_assert((:'poster'::jsonb)->>'recoveryKey' ~ '^[a-f0-9]{64}$','authorized creation returns a recovery key');
select public.fixture_assert(public.central_poster('load',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('3',64)))->>'recoveryKey'=(:'poster'::jsonb)->>'recoveryKey','fresh authorized session can recover the same poster');
select public.fixture_assert(not (public.central_poster('load',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('4',64))) ? 'recoveryKey'),'invalid session does not receive a recovery key');
select public.fixture_assert((public.central_poster('media',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('2',64),'mode','write','hash',repeat('c',64)))->>'allowed')::boolean,'authorized media write');
select public.fixture_assert(public.central_poster('logo_media',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('2',64),'mode','read','hash',repeat('a',64)))->>'schoolId'='1','student can read linked logo');
reset role;
insert into storage.objects values ('central-posters', :'poster_id' || '/' || repeat('c',64));
set local role anon;
select public.fixture_assert(public.central_poster('save',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('2',64),'revision',0,'state',jsonb_build_object('values','{"poster-project":"Synthetic"}'::jsonb,'media',jsonb_build_object('main',repeat('c',64)))))->>'revision'='1','autosave stores media reference and advances revision');
select public.fixture_assert(public.central_poster('save',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('3',64),'revision',0,'state','{"values":{"poster-project":"Stale"},"media":{}}'::jsonb))->>'error'='conflict','stale concurrent autosave rejected');
select public.fixture_assert(public.central_poster('submit',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('2',64),'revision',1))->>'submittedAt' is not null,'submission receipt');
select public.central_poster('submit',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('2',64),'revision',1));
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000104',true);
select public.fixture_assert(public.central_poster_check_access(jsonb_build_object('program','spacetech','id',:'poster_id')) = '{"ok":true}'::jsonb, 'access probe: authorized staff');
select public.fixture_assert(public.central_poster('archive',jsonb_build_object('program','spacetech','id',:'poster_id'))->>'archived'='true','authorized archive');
select public.fixture_assert(public.central_poster('unarchive',jsonb_build_object('program','spacetech','id',:'poster_id'))->>'archived'='false','authorized unarchive');
select public.fixture_assert(public.central_poster('delete',jsonb_build_object('program','spacetech','id',:'poster_id'))->>'deleted'='true','authorized soft deletion');
select public.fixture_assert(public.central_poster('restore',jsonb_build_object('program','spacetech','id',:'poster_id'))->>'deleted'='false','authorized restore');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.fixture_assert(public.central_poster('load',jsonb_build_object('program','spacetech','id',:'poster_id','session',repeat('2',64)))->>'error'='denied','restore does not revive revoked student sessions');
select public.fixture_assert(public.central_poster_check_access(jsonb_build_object('program','spacetech','id',:'poster_id', 'session',repeat('2',64))) = '{"error":"denied"}'::jsonb, 'access probe: restore cannot revive access');
reset role;
select public.fixture_assert((select count(*) from central_poster_private.submissions where poster_id=:'poster_id'::uuid)=1,'submission is idempotent');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.central_poster('staff_create',jsonb_build_object('program','premium','activityId','premium-960',
  'requestId','00000000-0000-4000-8000-000000000810','ticket',repeat('a',64),'session',repeat('b',64),'participants','[]'::jsonb))->>'id' as short_group_id \gset
select public.fixture_assert(:'short_group_id' is not null,'authenticated assigned instructor creates a group directly');
select public.central_poster('entry_link',jsonb_build_object('program','premium','id',:'short_group_id')) as short_entry \gset
select public.fixture_assert((:'short_entry'::jsonb)->>'pin' ~ '^[0-9]{4}$','instructor receives a linked four-digit PIN');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.fixture_assert(public.central_poster('entry_link',jsonb_build_object('program','premium','id',:'short_group_id'))->>'error'='denied','anonymous users cannot issue a group link');
select public.fixture_assert(public.central_poster('resume_short',jsonb_build_object('program','premium','id',:'short_group_id',
 'code',(:'short_entry'::jsonb)->>'pin','entryKey',(:'short_entry'::jsonb)->>'entryKey','session',repeat('c',64)))->>'id'=:'short_group_id','short PIN and group link resume the authorized poster');
reset role;
-- Model only the legacy load contract, which is supplied by the dashboard project.
insert into poster_private.posters (id, activity_id, code, creation_id, ticket_hash, state)
values ('00000000-0000-4000-8000-000000000301','space','200301',
        '00000000-0000-4000-8000-000000000302',sha256(convert_to('fixture-ticket','UTF8')),'{}');
insert into poster_private.sessions values
  (central_poster_private.token_hash(repeat('5',64)),'00000000-0000-4000-8000-000000000301',now()+interval '1 hour');
create function public.spacetech_poster(p_action text,p jsonb)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select coalesce((
    select jsonb_build_object('id', x.id,'state', x.state,'schoolId','1')
    from poster_private.posters x
    where (p_action='load' and x.id=(p->>'id')::uuid and
      (auth.uid()='00000000-0000-0000-0000-000000000101'::uuid or exists(
        select 1 from poster_private.sessions s where s.poster_id=x.id
          and s.token_hash=central_poster_private.token_hash(p->>'session') and s.expires_at>now())))
       or (p_action='resume' and x.code=p->>'code' and central_poster_private.token_hash(p->>'session') is not null)
  ), '{"error":"denied"}'::jsonb)
$$;
set local role anon;
select public.fixture_assert(public.spacetech_poster_recovery(jsonb_build_object('id','00000000-0000-4000-8000-000000000301','session',repeat('5',64)))->>'recoveryKey' ~ '^[a-f0-9]{64}$','authorized legacy session receives a recovery key');
select public.fixture_assert(not (public.spacetech_poster_recovery(jsonb_build_object('id','00000000-0000-4000-8000-000000000301','session',repeat('6',64))) ? 'recoveryKey'),'legacy recovery delegates to existing authorization');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.spacetech_group_entry('entry_link','{"id":"00000000-0000-4000-8000-000000000301"}') as legacy_entry \gset
select public.fixture_assert((:'legacy_entry'::jsonb)->>'pin'='0301','legacy group link keeps leading zeroes in the PIN');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.fixture_assert(public.spacetech_group_entry('resume_short',jsonb_build_object(
 'id','00000000-0000-4000-8000-000000000301','code','0301','entryKey',(:'legacy_entry'::jsonb)->>'entryKey',
 'session',repeat('6',64)))->>'id'='00000000-0000-4000-8000-000000000301','legacy linked PIN delegates to the existing resume contract');
select public.central_poster_end_session('spacetech','00000000-0000-4000-8000-000000000301',repeat('5',64));
select public.fixture_assert(not (public.spacetech_poster_recovery(jsonb_build_object('id','00000000-0000-4000-8000-000000000301','session',repeat('5',64))) ? 'recoveryKey'),'shared exit revokes the legacy session');
reset role;
rollback;
