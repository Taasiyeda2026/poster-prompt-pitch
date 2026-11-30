-- Synthetic disposable database only. No live Supabase connection is needed.
begin;
create or replace function public.fixture_assert(ok boolean, description text) returns void
language plpgsql as $$ begin
  if ok is distinct from true then raise exception '%',description; end if;
  raise notice 'PASS %',description;
end $$;

-- Exercise the shared wrapper for all eight programs without changing rollout
-- flags in production or exposing courses whose content remains disabled.
update central_poster_private.program_rollout
set cloud_enabled=true,modules=jsonb_set(modules,'{poster}','true');
insert into public.activities(row_id,emp_id,school_id,school,gefen_number,activity_season)
select 'idle-'||program,101,1,'Synthetic School',gefen_number,season
from (select distinct on (program) program,gefen_number,season
      from central_poster_private.program_activities order by program,season) m;
insert into central_poster_private.posters(id,activity_id,program,code,creation_id,ticket_hash,state)
select extensions.gen_random_uuid(),a.row_id,m.program,
       (700000+row_number() over(order by m.program))::text,
       extensions.gen_random_uuid(),extensions.digest(m.program,'sha256'),'{"values":{},"media":{}}'
from public.activities a
join (select distinct program from central_poster_private.program_activities) m
on a.row_id='idle-'||m.program;

select public.fixture_auth('');
do $$
declare item record; token text; result jsonb; deadline timestamptz;
begin
  for item in select * from central_poster_private.posters where activity_id like 'idle-%' loop
    token:=encode(extensions.digest('idle-'||item.program,'sha256'),'hex');
    result:=public.central_poster('resume',jsonb_build_object('program',item.program,'code',item.code,'session',token));
    if result ? 'error' then raise exception 'resume failed for %: %',item.program,result; end if;
    deadline:=(result#>>'{_session,expiresAt}')::timestamptz;
    if deadline not between clock_timestamp()+interval '89 minutes' and clock_timestamp()+interval '91 minutes' then
      raise exception 'initial session duration is not 90 minutes: %',item.program;
    end if;
    update central_poster_private.sessions set expires_at=clock_timestamp()+interval '4 minutes'
      where token_hash=extensions.digest(token,'sha256');
    result:=public.central_poster('load',jsonb_build_object('program',item.program,'id',item.id,'session',token));
    deadline:=(result#>>'{_session,expiresAt}')::timestamptz;
    if deadline > clock_timestamp()+interval '5 minutes' then raise exception 'background load renewed idle timeout'; end if;
    result:=public.central_poster('session_touch',jsonb_build_object('program',item.program,'id',item.id,'session',token));
    deadline:=(result#>>'{_session,expiresAt}')::timestamptz;
    if deadline < clock_timestamp()+interval '89 minutes' then raise exception 'activity did not renew idle timeout'; end if;
    update central_poster_private.sessions set expires_at=clock_timestamp()-interval '1 second'
      where token_hash=extensions.digest(token,'sha256');
    result:=public.central_poster('session_touch',jsonb_build_object('program',item.program,'id',item.id,'session',token));
    if result->>'error' is distinct from 'denied' then raise exception 'expired token revived itself'; end if;
    result:=public.central_poster('save',jsonb_build_object('program',item.program,'id',item.id,'session',token,
      'revision',0,'state',jsonb_build_object('values','{}'::jsonb,'media','{}'::jsonb)));
    if result->>'error' is distinct from 'denied' then raise exception 'expired token saved data'; end if;
    raise notice 'PASS %: resume, unchanged deadline on load, activity renewal and expired save denial',item.program;
  end loop;
end $$;

select public.fixture_auth('00000000-0000-0000-0000-000000000101');
select public.fixture_assert(
  public.central_poster('manage','{"program":"premium"}') ? '_session',
  'Dashboard instructor session receives a server-owned idle deadline');
update poster_session_private.staff_idle set expires_at=clock_timestamp()+interval '4 minutes';
select public.fixture_assert(
  (public.central_poster('manage','{"program":"premium"}')#>>'{_session,expiresAt}')::timestamptz
    < clock_timestamp()+interval '5 minutes',
  'background management calls do not renew instructor sessions');
select public.fixture_assert(
  (public.central_poster('session_touch','{"program":"premium"}')#>>'{_session,expiresAt}')::timestamptz
    > clock_timestamp()+interval '89 minutes',
  'initiated activity renews the existing Dashboard session');
update poster_session_private.staff_idle set expires_at=clock_timestamp()-interval '1 second';
select public.fixture_assert(public.central_poster('manage','{"program":"premium"}')->>'error'='session_expired',
  'expired staff session is enforced by the RPC server');
select public.fixture_auth('00000000-0000-0000-0000-000000000101');
select public.fixture_assert(public.central_poster('session_touch','{"program":"premium"}')->>'error'='session_expired',
  'a refreshed JWT with the same Supabase session ID cannot revive an expired session');

select public.fixture_auth('00000000-0000-0000-0000-000000000104');
select public.fixture_assert(public.central_poster('manage','{"program":"premium"}') ? '_session',
  'administrator uses the same Dashboard idle policy');
select public.central_poster('session_end','{"program":"premium"}');
select public.fixture_assert(public.central_poster('manage','{"program":"premium"}')->>'error'='session_expired',
  'explicit logout immediately revokes staff access even with the same JWT');
select public.fixture_assert(
  not has_function_privilege('authenticated','poster_session_private.central_poster_before_idle(text,jsonb)','EXECUTE')
  and not has_schema_privilege('anon','poster_session_private','USAGE'),
  'browser roles cannot bypass idle enforcement by calling the original engine');
rollback;
