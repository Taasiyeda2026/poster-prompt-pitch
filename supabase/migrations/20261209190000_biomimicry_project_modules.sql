-- Inert until individual biomimicry-elementary module flags are enabled.
begin;

alter function central_poster_private.central_poster(text,jsonb) rename to central_poster_before_biomimicry;
revoke all on function central_poster_private.central_poster_before_biomimicry(text,jsonb)
  from public, anon, authenticated;

-- The poster editor still owns poster content and its revision. Preserve the
-- current module bag under the same row lock the existing save uses.
create function central_poster_private.central_poster(p_action text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  loaded jsonb;
  saved jsonb;
  modules jsonb;
begin
  if p_action is distinct from 'save' or p->>'program' is distinct from 'biomimicry-elementary'
     or jsonb_typeof(p->'state') is distinct from 'object' then
    return central_poster_private.central_poster_before_biomimicry(p_action, p);
  end if;

  loaded := central_poster_private.central_poster_before_biomimicry('load', p-'state');
  if not coalesce(loaded ? 'state', false) then return loaded; end if;

  modules := loaded#>'{state,modules}';
  if modules is null and not (p->'state' ? 'modules') then
    return central_poster_private.central_poster_before_biomimicry('save', p);
  end if;

  saved := central_poster_private.central_poster_before_biomimicry(
    'save', jsonb_set(p, '{state}', (p->'state')-'modules'));
  if saved ? 'revision' and modules is not null then
    update central_poster_private.posters
       set state = jsonb_set(state, '{modules}', modules)
     where id = (p->>'id')::uuid and program = 'biomimicry-elementary';
  end if;
  return saved;
end $$;
revoke all on function central_poster_private.central_poster(text,jsonb) from public, anon, authenticated;

create function public.biomimicry_project_module(p_action text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  module_id text := p->>'module';
  requested_state jsonb := p->'state';
  requested_status text := p->>'status';
  loaded jsonb;
  modules jsonb;
  entry jsonb;
  envelope jsonb;
  current_state jsonb;
  current_revision bigint;
  current_status text;
begin
  if jsonb_typeof(p) is distinct from 'object'
    or p_action is null or p_action not in ('read', 'save')
    or coalesce(p->>'id', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or octet_length(p::text) > 65536 then
    return jsonb_build_object('error', 'invalid');
  end if;
  if p->>'program' is distinct from 'biomimicry-elementary'
    or module_id is null or module_id not in ('research', 'product', 'prompt', 'pitch')
    or not exists (select 1 from central_poster_private.program_rollout r
      where r.program = 'biomimicry-elementary' and r.cloud_enabled
        and r.modules->>'poster' = 'true' and r.modules->>module_id = 'true') then
    return jsonb_build_object('error', 'denied');
  end if;

  -- Authorize using the live poster contract, which takes a row lock before
  -- returning state and checks activity scope, staff identity and expiry.
  loaded := public.central_poster('load', jsonb_build_object(
    'id', p->>'id', 'program', 'biomimicry-elementary', 'session', p->>'session'));
  if not coalesce(loaded ? 'state', false) then return jsonb_build_object('error', 'denied'); end if;

  modules := coalesce(loaded#>'{state,modules}', '{}'::jsonb);
  if jsonb_typeof(modules) is distinct from 'object' then
    return jsonb_build_object('error', 'invalid');
  end if;
  entry := modules->module_id;
  current_state := coalesce(entry->'state', entry, '{}'::jsonb);
  current_status := coalesce(entry->>'status', case when entry is null then 'not_started' else 'in_progress' end);
  current_revision := coalesce((entry->>'revision')::bigint, 0);
  envelope := jsonb_build_object('schemaVersion', 1, 'revision', current_revision,
    'status', current_status, 'updatedAt', entry->'updatedAt', 'state', current_state);
  if p_action = 'read' then return envelope; end if;
  if loaded->>'archived' = 'true' then return jsonb_build_object('error', 'denied'); end if;

  if jsonb_typeof(requested_state) is distinct from 'object'
    or requested_status is null or requested_status not in ('not_started', 'in_progress', 'completed')
    or jsonb_typeof(p->'revision') is distinct from 'number'
    or coalesce(p->>'revision', '') !~ '^[0-9]{1,15}$'
    or requested_state::text ~* 'data:[^,]*;base64,' then
    return jsonb_build_object('error', 'invalid');
  end if;
  if requested_state = current_state and requested_status = current_status then return envelope; end if;
  if (p->>'revision')::bigint <> current_revision then
    return jsonb_build_object('error', 'conflict');
  end if;

  envelope := jsonb_build_object('schemaVersion', 1, 'revision', current_revision + 1,
    'status', requested_status, 'updatedAt', now(), 'state', requested_state);
  if entry ? 'state' then envelope := entry || envelope; end if;
  update central_poster_private.posters
     set state = jsonb_set(state, '{modules}', jsonb_set(modules, array[module_id], envelope))
   where id = (p->>'id')::uuid and program = 'biomimicry-elementary';
  return envelope;
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('error', 'invalid');
end $$;
revoke all on function public.biomimicry_project_module(text,jsonb) from public, anon, authenticated;
grant execute on function public.biomimicry_project_module(text,jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
