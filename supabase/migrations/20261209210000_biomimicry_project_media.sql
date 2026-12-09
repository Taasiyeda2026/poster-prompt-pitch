begin;

create function central_poster_private.biomimicry_image_hashes(draft jsonb)
returns setof text language sql immutable set search_path = pg_catalog as $$
  select value from jsonb_each_text(case when jsonb_typeof(draft->'images')='object'
    then draft->'images' else '{}'::jsonb end)
  union
  select value->>'hash' from jsonb_array_elements(case when jsonb_typeof(draft->'imageHistory')='array'
    then draft->'imageHistory' else '[]'::jsonb end)
$$;
revoke all on function central_poster_private.biomimicry_image_hashes(jsonb) from public, anon, authenticated;

alter function public.biomimicry_project_module(text,jsonb) rename to biomimicry_project_module_base;
alter function public.biomimicry_project_module_base(text,jsonb) set schema central_poster_private;
revoke all on function central_poster_private.biomimicry_project_module_base(text,jsonb) from public, anon, authenticated;

create function public.biomimicry_project_module(p_action text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  draft jsonb := p->'state';
  checked jsonb;
begin
  if p_action = 'save' and p->>'program' = 'biomimicry-elementary' and p->>'module' = 'prompt'
    and jsonb_typeof(draft) = 'object' and (draft ? 'images' or draft ? 'imageHistory') then
    if octet_length(p::text) > 65536 then return jsonb_build_object('error','invalid'); end if;
    checked := central_poster_private.biomimicry_project_module_base('read', p-'state');
    if not (checked ? 'state') then return checked; end if;
    if (draft ? 'images' and jsonb_typeof(draft->'images') is distinct from 'object')
      or (draft ? 'imageHistory' and jsonb_typeof(draft->'imageHistory') is distinct from 'array') then
      return jsonb_build_object('error','invalid');
    end if;
    if exists (select 1 from jsonb_object_keys(coalesce(draft->'images','{}')) slots(slot)
       where slot not in ('overview','usage','inspiration'))
      or exists (select 1 from jsonb_array_elements(coalesce(draft->'imageHistory','[]')) previous
        where coalesce(previous->>'slot','') not in ('overview','usage','inspiration'))
      or exists (select 1 from central_poster_private.biomimicry_image_hashes(draft) hashes(hash)
        where coalesce(hash,'') !~ '^[0-9a-f]{64}$' or not exists (
          select 1 from storage.objects o where o.bucket_id='central-posters'
            and o.name= (p->>'id') || '/' || hash
        )) then
      return jsonb_build_object('error','invalid');
    end if;
  end if;
  return central_poster_private.biomimicry_project_module_base(p_action,p);
end $$;
revoke all on function public.biomimicry_project_module(text,jsonb) from public, anon, authenticated;
grant execute on function public.biomimicry_project_module(text,jsonb) to anon, authenticated;

create function public.biomimicry_project_media(p_action text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  prompt jsonb;
begin
  if p_action is distinct from 'media' or p->>'program' is distinct from 'biomimicry-elementary'
    or octet_length(p::text)>2048 or coalesce(p->>'hash','') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('error','invalid');
  end if;
  prompt := central_poster_private.biomimicry_project_module_base('read', p || '{"module":"prompt"}');
  if not coalesce(prompt ? 'state', false) then return jsonb_build_object('error','denied'); end if;
  if p->>'mode'='write' then return public.central_poster('media', p); end if;
  if p->>'mode'='read' and exists (
    select 1 from central_poster_private.biomimicry_image_hashes(prompt->'state') refs(hash)
    where hash=p->>'hash'
  ) then return jsonb_build_object('allowed',true); end if;
  return jsonb_build_object('error','denied');
end $$;
revoke all on function public.biomimicry_project_media(text,jsonb) from public, anon, authenticated;
grant execute on function public.biomimicry_project_media(text,jsonb) to anon, authenticated;

notify pgrst,'reload schema';
commit;
