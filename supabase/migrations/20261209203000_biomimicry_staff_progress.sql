begin;

-- Add statuses to the existing, activity-scoped management response.
alter function central_poster_private.central_poster(text,jsonb) rename to central_poster_with_module_protection;
create or replace function central_poster_private.central_poster_with_module_protection(p_action text, p jsonb default '{}'::jsonb)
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

  if jsonb_typeof(loaded#>'{state,values}') = 'object'
     and jsonb_typeof(p#>'{state,values}') = 'object' then
    p := jsonb_set(p,'{state,values}',(loaded#>'{state,values}') || (p#>'{state,values}'));
  end if;

  modules := loaded#>'{state,modules}';
  if modules is null and not (p->'state' ? 'modules') then
    return central_poster_private.central_poster_before_biomimicry('save', p);
  end if;

  if loaded->>'archived' = 'true' then return jsonb_build_object('error','denied'); end if;
  if (p->'state')-'modules' = (loaded->'state')-'modules' then
    return loaded-'state'-'recoveryKey';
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
revoke all on function central_poster_private.central_poster_with_module_protection(text,jsonb) from public, anon, authenticated;

create function central_poster_private.central_poster(p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  result jsonb;
  activities jsonb;
begin
  result := central_poster_private.central_poster_with_module_protection(p_action,p);
  if p_action = 'manage' and p->>'program'='biomimicry-elementary' and result ? 'activities' then
    select coalesce(jsonb_agg(jsonb_set(a.entry,'{posters}',(
      select coalesce(jsonb_agg(group_row.entry || jsonb_build_object('moduleStatus',jsonb_build_object(
        'poster',case when group_row.entry->>'submittedAt' is not null then 'completed'
                      when coalesce((group_row.entry->>'revision')::bigint,0)>0 then 'in_progress' else 'not_started' end,
        'research',central_poster_private.biomimicry_module_status(x.state,'research'),
        'product',central_poster_private.biomimicry_module_status(x.state,'product'),
        'prompt',central_poster_private.biomimicry_module_status(x.state,'prompt'),
        'pitch',central_poster_private.biomimicry_module_status(x.state,'pitch')
      )) order by group_row.position),'[]'::jsonb)
      from jsonb_array_elements(a.entry->'posters') with ordinality group_row(entry,position)
      join central_poster_private.posters x on x.id=(group_row.entry->>'id')::uuid and x.program='biomimicry-elementary'
    )) order by a.position),'[]'::jsonb) into activities
    from jsonb_array_elements(result->'activities') with ordinality a(entry,position);
    return jsonb_set(result,'{activities}',activities);
  end if;
  return result;
end $$;
revoke all on function central_poster_private.central_poster(text,jsonb) from public, anon, authenticated;

create function central_poster_private.biomimicry_module_status(p_state jsonb,p_module text)
returns text language sql immutable set search_path=pg_catalog as $$
  select case
    when p_state#>>array['modules',p_module,'status'] in ('not_started','in_progress','completed')
      then p_state#>>array['modules',p_module,'status']
    when p_state->'modules' ? p_module then 'in_progress'
    else 'not_started' end
$$;
revoke all on function central_poster_private.biomimicry_module_status(jsonb,text) from public, anon, authenticated;

alter function public.biomimicry_project_module(text,jsonb) rename to biomimicry_project_module_with_media;
alter function public.biomimicry_project_module_with_media(text,jsonb) set schema central_poster_private;
revoke all on function central_poster_private.biomimicry_project_module_with_media(text,jsonb) from public, anon, authenticated;

create function public.biomimicry_project_module(p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  result jsonb;
  loaded jsonb;
begin
  result := central_poster_private.biomimicry_project_module_with_media(p_action,p);
  if p_action = 'read' and result ? 'state' then
    loaded := public.central_poster('load',jsonb_build_object('id',p->>'id','program',p->>'program','session',p->>'session'));
    return result || jsonb_build_object('feedback',loaded#>array['state','modules',p->>'module','feedback']);
  end if;
  return result;
end $$;
revoke all on function public.biomimicry_project_module(text,jsonb) from public, anon, authenticated;
grant execute on function public.biomimicry_project_module(text,jsonb) to anon, authenticated;

create function public.biomimicry_project_feedback(p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  module_id text := p->>'module';
  feedback_text text := p->>'text';
  loaded jsonb;
  envelope jsonb;
  modules jsonb;
  entry jsonb;
  current_feedback jsonb;
  saved_feedback jsonb;
  current_revision bigint;
begin
  if auth.uid() is null or p->>'program' is distinct from 'biomimicry-elementary'
    or module_id is null or module_id not in ('research','product','prompt','pitch') then
    return jsonb_build_object('error','denied');
  end if;
  if p_action is distinct from 'save' or octet_length(p::text)>8192
    or coalesce(p->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or jsonb_typeof(p->'text') is distinct from 'string' or char_length(feedback_text)>1200
    or jsonb_typeof(p->'revision') is distinct from 'number' or coalesce(p->>'revision','') !~ '^[0-9]{1,15}$' then
    return jsonb_build_object('error','invalid');
  end if;

  -- Omit the group session so only existing management permissions apply.
  loaded := public.central_poster('load',jsonb_build_object('id',p->>'id','program','biomimicry-elementary'));
  if not coalesce(loaded ? 'state',false) or loaded->>'archived'='true' then
    return jsonb_build_object('error','denied');
  end if;
  envelope := central_poster_private.biomimicry_project_module_base('read',p-'session');
  if not (envelope ? 'state') then return envelope; end if;

  modules := coalesce(loaded#>'{state,modules}','{}'::jsonb);
  entry := modules->module_id;
  current_feedback := entry->'feedback';
  current_revision := coalesce((current_feedback->>'revision')::bigint,0);
  if feedback_text = current_feedback->>'text' then return current_feedback; end if;
  if (p->>'revision')::bigint <> current_revision then return jsonb_build_object('error','conflict'); end if;

  saved_feedback := jsonb_build_object('text',feedback_text,'revision',current_revision+1,'updatedAt',now());
  if not coalesce(entry ? 'state',false) then entry := envelope; end if;
  update central_poster_private.posters
    set state=jsonb_set(state,'{modules}',jsonb_set(modules,array[module_id],entry || jsonb_build_object('feedback',saved_feedback)))
    where id=(p->>'id')::uuid and program='biomimicry-elementary';
  return saved_feedback;
end $$;
revoke all on function public.biomimicry_project_feedback(text,jsonb) from public, anon, authenticated;
grant execute on function public.biomimicry_project_feedback(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
