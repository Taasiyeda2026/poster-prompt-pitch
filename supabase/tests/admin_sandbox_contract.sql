-- Synthetic disposable database contract test for Admin Sandbox & Master Code.
begin;

create or replace function public.sandbox_assert(ok boolean, description text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then
    raise exception 'ASSERT FAILED: %', description;
  end if;
  raise notice 'PASS %', description;
end $$;

-- Verify private schema isolation from browser roles.
select public.sandbox_assert(
  not has_schema_privilege('anon', 'poster_sandbox_private', 'USAGE')
  and not has_schema_privilege('authenticated', 'poster_sandbox_private', 'USAGE')
  and not has_function_privilege('authenticated', 'poster_sandbox_private.set_master_code(text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.poster_admin_sandbox(text,jsonb)', 'EXECUTE'),
  'sandbox private schema and admin RPC are strictly restricted');

-- Anonymous and non-admin staff are denied.
select set_config('request.jwt.claim.sub', '', true);
select public.sandbox_assert(
  public.poster_admin_sandbox('status', '{}')->>'error' = 'denied',
  'anonymous user is denied sandbox access');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
select public.sandbox_assert(
  public.poster_admin_sandbox('status', '{}')->>'error' = 'denied',
  'instructor is denied sandbox access');

-- Admin sees not_configured before master code is set.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000104', true);
select public.sandbox_assert(
  (public.poster_admin_sandbox('status', '{}')->>'configured')::boolean = false,
  'admin sees configured=false before master code setup');
select public.sandbox_assert(
  public.poster_admin_sandbox('unlock', '{"code":"TestMaster#2026"}')->>'error' = 'not_configured',
  'unlock returns not_configured before setup');

-- Configure master code securely via server-only helper (bcrypt stored, never plaintext).
select poster_sandbox_private.set_master_code('TestMaster#2026', 'fixture');
select public.sandbox_assert(
  (select code_hash from poster_sandbox_private.master_codes where id = 1) <> 'TestMaster#2026'
  and (select code_hash from poster_sandbox_private.master_codes where id = 1) like '$2%',
  'master code is stored as bcrypt hash, never plaintext');

-- Wrong code is rejected and rate-limited after 5 failed attempts.
do $$
declare
  i integer;
  res jsonb;
begin
  for i in 1..5 loop
    res := public.poster_admin_sandbox('unlock', '{"code":"WrongCode#999"}');
    if res->>'error' is distinct from 'code' then
      raise exception 'expected code error on attempt %, got %', i, res;
    end if;
  end loop;
  res := public.poster_admin_sandbox('unlock', '{"code":"TestMaster#2026"}');
  if res->>'error' is distinct from 'rate_limit' then
    raise exception 'expected rate_limit after 5 failures, got %', res;
  end if;
  raise notice 'PASS wrong master code denied and rate-limited after 5 failures';
end $$;

-- Reset rate-limit bucket in fixture so we can test valid unlock & full 8-course lifecycle.
delete from poster_sandbox_private.attempts;

do $$
declare
  unlock_res jsonb;
  unlock_token text;
  programs text[] := array[
    'spacetech', 'premium', 'portzot-derech', 'rokhim-olam',
    'biomimicry-elementary', 'biomimicry-middle', 'artificial-intelligence', 'applied-ai'
  ];
  prog text;
  sess text;
  entered jsonb;
  loaded jsonb;
  saved jsonb;
  media_w jsonb;
  media_r jsonb;
  submitted jsonb;
  bio_mod jsonb;
  bio_media jsonb;
  img_hash text := repeat('a', 64);
  prem_id uuid;
  prem_sess text;
  space_id uuid;
  space_sess text;
  bio_id uuid;
  bio_sess text;
  real_posters_before bigint;
  real_activities_before bigint;
  real_subs_before bigint;
  legacy_posters_before bigint;
  legacy_subs_before bigint;
begin
  select count(*) into real_posters_before from central_poster_private.posters;
  select count(*) into real_activities_before from public.activities;
  select count(*) into real_subs_before from central_poster_private.submissions;
  select count(*) into legacy_posters_before from poster_private.posters;
  select count(*) into legacy_subs_before from poster_private.submissions;

  unlock_res := public.poster_admin_sandbox('unlock', '{"code":"TestMaster#2026"}');
  if coalesce((unlock_res->>'unlocked')::boolean, false) is not true then
    raise exception 'valid master code failed to unlock: %', unlock_res;
  end if;
  unlock_token := unlock_res->>'unlockToken';

  foreach prog in array programs loop
    sess := encode(extensions.digest('sandbox-sess:' || prog, 'sha256'), 'hex');
    entered := public.poster_admin_sandbox('enter', jsonb_build_object(
      'unlockToken', unlock_token, 'program', prog, 'session', sess));
    if coalesce((entered->>'sandbox')::boolean, false) is not true then
      raise exception 'enter failed for %: %', prog, entered;
    end if;

    -- Save values + media + submit through the real RPCs (legacy for spacetech, central for others).
    if prog = 'spacetech' then
      space_id := (entered->>'id')::uuid;
      space_sess := sess;
      media_w := poster_sandbox_private.handle_poster_action('spacetech', 'media', jsonb_build_object(
        'id', space_id, 'session', sess, 'hash', img_hash, 'mode', 'write'));
      if coalesce((media_w->>'allowed')::boolean, false) is not true then
        raise exception 'spacetech sandbox media write failed: %', media_w;
      end if;
      insert into storage.objects(bucket_id, name) values ('spacetech-posters', space_id::text || '/' || img_hash);
      saved := poster_sandbox_private.handle_poster_action('spacetech', 'save', jsonb_build_object(
        'id', space_id, 'session', sess, 'revision', 0,
        'state', jsonb_build_object('values', jsonb_build_object('poster-project', 'SpaceTech Sandbox'),
                                    'media', jsonb_build_object('main', img_hash), 'design', '{}'::jsonb)));
      if (saved->>'revision')::bigint <> 1 then
        raise exception 'spacetech sandbox save failed: %', saved;
      end if;
      media_r := poster_sandbox_private.handle_poster_action('spacetech', 'media', jsonb_build_object(
        'id', space_id, 'session', sess, 'hash', img_hash, 'mode', 'read'));
      if coalesce((media_r->>'allowed')::boolean, false) is not true then
        raise exception 'spacetech sandbox media read failed: %', media_r;
      end if;
      loaded := poster_sandbox_private.handle_poster_action('spacetech', 'load', jsonb_build_object('id', space_id, 'session', sess));
      if loaded#>>'{state,values,poster-project}' is distinct from 'SpaceTech Sandbox' then
        raise exception 'spacetech sandbox reload mismatch: %', loaded;
      end if;
      submitted := poster_sandbox_private.handle_poster_action('spacetech', 'submit', jsonb_build_object('id', space_id, 'session', sess, 'revision', 1));
      if not (submitted ? 'submittedAt') then
        raise exception 'spacetech sandbox submit failed: %', submitted;
      end if;
    else
      media_w := public.central_poster('media', jsonb_build_object(
        'program', prog, 'id', entered->>'id', 'session', sess, 'hash', img_hash, 'mode', 'write'));
      if coalesce((media_w->>'allowed')::boolean, false) is not true then
        raise exception 'central sandbox media write failed for %: %', prog, media_w;
      end if;
      insert into storage.objects(bucket_id, name) values ('central-posters', (entered->>'id') || '/' || img_hash);
      saved := public.central_poster('save', jsonb_build_object(
        'program', prog, 'id', entered->>'id', 'session', sess, 'revision', 0,
        'state', jsonb_build_object('values', jsonb_build_object('poster-project', 'Sandbox ' || prog),
                                    'media', jsonb_build_object('main', img_hash), 'design', '{}'::jsonb)));
      if (saved->>'revision')::bigint <> 1 then
        raise exception 'central sandbox save failed for %: %', prog, saved;
      end if;
      media_r := public.central_poster('media', jsonb_build_object(
        'program', prog, 'id', entered->>'id', 'session', sess, 'hash', img_hash, 'mode', 'read'));
      if coalesce((media_r->>'allowed')::boolean, false) is not true then
        raise exception 'central sandbox media read failed for %: %', prog, media_r;
      end if;
      submitted := public.central_poster('submit', jsonb_build_object(
        'program', prog, 'id', entered->>'id', 'session', sess, 'revision', 1));
      if not (submitted ? 'submittedAt') then
        raise exception 'central sandbox submit failed for %: %', prog, submitted;
      end if;
      if prog = 'premium' then prem_id := (entered->>'id')::uuid; prem_sess := sess; end if;
      if prog = 'biomimicry-elementary' then bio_id := (entered->>'id')::uuid; bio_sess := sess; end if;
    end if;
  end loop;
  raise notice 'PASS all 8 courses (including SpaceTech legacy and non-public portzot-derech) enter/save/media/submit';

  -- Biomimicry elementary project modules + project media work in sandbox.
  bio_mod := public.biomimicry_project_module('save', jsonb_build_object(
    'program', 'biomimicry-elementary', 'id', bio_id, 'session', bio_sess,
    'module', 'research', 'revision', 0, 'status', 'in_progress',
    'state', jsonb_build_object('organism', 'gecko')));
  if (bio_mod->>'revision')::bigint <> 1 then
    raise exception 'biomimicry sandbox module save failed: %', bio_mod;
  end if;
  bio_mod := public.biomimicry_project_module('save', jsonb_build_object(
    'program', 'biomimicry-elementary', 'id', bio_id, 'session', bio_sess,
    'module', 'prompt', 'revision', 0, 'status', 'in_progress',
    'state', jsonb_build_object('images', jsonb_build_object('overview', img_hash))));
  if (bio_mod->>'revision')::bigint <> 1 then
    raise exception 'biomimicry sandbox prompt image save failed: %', bio_mod;
  end if;
  bio_media := public.biomimicry_project_media('media', jsonb_build_object(
    'program', 'biomimicry-elementary', 'id', bio_id, 'session', bio_sess,
    'hash', img_hash, 'mode', 'read'));
  if coalesce((bio_media->>'allowed')::boolean, false) is not true then
    raise exception 'biomimicry sandbox project media read failed: %', bio_media;
  end if;
  raise notice 'PASS biomimicry-elementary project modules and project media work in sandbox';

  -- Absolute isolation from real tables.
  if (select count(*) from central_poster_private.posters) <> real_posters_before
    or (select count(*) from public.activities) <> real_activities_before
    or (select count(*) from central_poster_private.submissions) <> real_subs_before
    or (select count(*) from poster_private.posters) <> legacy_posters_before
    or (select count(*) from poster_private.submissions) <> legacy_subs_before then
    raise exception 'sandbox leaked rows into real production tables!';
  end if;
  raise notice 'PASS zero sandbox rows leaked into activities, real posters, or submissions';

  -- Resetting premium requires confirm=true and affects ONLY premium.
  if (public.poster_admin_sandbox('reset', jsonb_build_object(
    'unlockToken', unlock_token, 'program', 'premium'))->>'error') is distinct from 'invalid' then
    raise exception 'reset without confirm=true should be rejected';
  end if;
  if coalesce((public.poster_admin_sandbox('reset', jsonb_build_object(
    'unlockToken', unlock_token, 'program', 'premium', 'confirm', 'true'))->>'reset')::boolean, false) is not true then
    raise exception 'reset premium failed';
  end if;
  if (public.central_poster('load', jsonb_build_object(
    'program', 'premium', 'id', prem_id, 'session', prem_sess))->>'error') is distinct from 'denied' then
    raise exception 'old premium sandbox session should be revoked on reset';
  end if;
  if (poster_sandbox_private.handle_poster_action('spacetech', 'load', jsonb_build_object(
    'id', space_id, 'session', space_sess))#>>'{state,values,poster-project}') is distinct from 'SpaceTech Sandbox' then
    raise exception 'resetting premium must not affect spacetech sandbox';
  end if;
  raise notice 'PASS single-course reset clears only that course and revokes its old sessions';

  -- Revoking admin role immediately blocks active sandbox sessions.
  update public.users set role = 'instructor' where auth_user_id = '00000000-0000-0000-0000-000000000104';
  if (poster_sandbox_private.handle_poster_action('spacetech', 'load', jsonb_build_object(
    'id', space_id, 'session', space_sess))->>'error') is distinct from 'denied' then
    raise exception 'downgraded admin must immediately lose active sandbox session access';
  end if;
  raise notice 'PASS revoking admin role immediately invalidates active sandbox sessions';
end $$;

rollback;
