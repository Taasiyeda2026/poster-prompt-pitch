-- Requires the existing SpaceTech migrations, not an imitation of its RPC.
begin;
create or replace function public.fixture_assert(ok boolean, description text) returns void
language plpgsql as $$ begin
  if ok is distinct from true then raise exception '%',description; end if;
  raise notice 'PASS %',description;
end $$;
select public.fixture_assert(to_regprocedure('poster_session_private.spacetech_poster_before_idle(text,jsonb)') is not null,
  'the real legacy SpaceTech engine is wrapped by server idle enforcement');
insert into poster_private.posters(id,activity_id,code,creation_id,ticket_hash,state)
values('10000000-0000-4000-8000-000000000090','space','789123',
       '10000000-0000-4000-8000-000000000091',extensions.digest('legacy-idle','sha256'),
       '{"values":{},"media":{}}');
select public.fixture_auth('');
select public.fixture_assert(public.spacetech_poster('resume',
  '{"code":"789123","session":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}') ? '_session',
  'legacy group login receives a 90-minute server session');
update poster_private.sessions set expires_at=clock_timestamp()+interval '4 minutes'
 where poster_id='10000000-0000-4000-8000-000000000090';
select public.fixture_assert((public.spacetech_poster('session_status',
  '{"id":"10000000-0000-4000-8000-000000000090","session":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}')
  #>>'{_session,expiresAt}')::timestamptz<clock_timestamp()+interval '5 minutes',
  'legacy background checks do not renew access');
select public.fixture_assert((public.spacetech_poster('session_touch',
  '{"id":"10000000-0000-4000-8000-000000000090","session":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}')
  #>>'{_session,expiresAt}')::timestamptz>clock_timestamp()+interval '89 minutes',
  'legacy intentional activity renews the existing hashed group session');
update poster_private.sessions set expires_at=clock_timestamp()-interval '1 second'
 where poster_id='10000000-0000-4000-8000-000000000090';
select public.fixture_assert(public.spacetech_poster('load',
  '{"id":"10000000-0000-4000-8000-000000000090","session":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}')->>'error'='denied',
  'legacy expired access is denied by the original server engine');
select public.fixture_auth('00000000-0000-0000-0000-000000000101');
select public.fixture_assert(public.spacetech_poster('manage','{}') ? '_session',
  'legacy instructors share the Dashboard Supabase idle session');
update public.users set is_active=false where auth_user_id=auth.uid();
select public.fixture_assert(public.spacetech_poster('manage','{}')->>'error'='denied',
  'Dashboard permission revocation takes effect on the next legacy request');
select public.fixture_assert(public.central_poster('manage','{"program":"premium"}')->>'error'='denied',
  'Dashboard permission revocation takes effect on the next central request');
rollback;
