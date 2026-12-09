begin;

create function public.biomimicry_poster_import(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  limits constant jsonb := '{"poster-project":40,"short-desc":115,"problem":70,"need":70,"organism":40,
    "system":30,"mechanism":115,"function":95,"question":75,"product":95,"solution":115,
    "feedback":60,"improvement":60,"conclusion":115}';
  loaded jsonb;
  poster_state jsonb;
  poster_values jsonb;
  poster_media jsonb;
  input_values jsonb := coalesce(p->'values','{}'::jsonb);
  input_media jsonb := coalesce(p->'media','{}'::jsonb);
  prompt jsonb;
  item record;
  applied text[] := '{}';
  kept text[] := '{}';
  saved_revision bigint;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>8192
    or jsonb_typeof(input_values) is distinct from 'object' or jsonb_typeof(input_media) is distinct from 'object'
    or coalesce(p->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('error','invalid');
  end if;
  if p->>'program' is distinct from 'biomimicry-elementary' or not exists (
    select 1 from central_poster_private.program_rollout r where r.program='biomimicry-elementary'
      and r.cloud_enabled and r.modules->>'poster'='true' and r.modules->>'pitch'='true'
  ) then return jsonb_build_object('error','denied'); end if;

  loaded := public.central_poster('load', p-'values'-'media');
  if not coalesce(loaded ? 'state',false) or loaded->>'archived'='true' then
    return jsonb_build_object('error','denied');
  end if;
  poster_state := loaded->'state';
  poster_values := coalesce(poster_state->'values','{}'::jsonb);
  poster_media := coalesce(poster_state->'media','{}'::jsonb);
  if jsonb_typeof(poster_values) is distinct from 'object' or jsonb_typeof(poster_media) is distinct from 'object' then
    return jsonb_build_object('error','invalid');
  end if;

  for item in select * from jsonb_each(input_values) loop
    if not (limits ? item.key) or jsonb_typeof(item.value) is distinct from 'string'
      or char_length(item.value #>> '{}') > (limits->>item.key)::int
      or btrim(item.value #>> '{}') = '' then return jsonb_build_object('error','invalid'); end if;
    if coalesce(poster_values->>item.key,'') <> '' then
      kept := array_append(kept,item.key);
    else
      poster_values := jsonb_set(poster_values,array[item.key],item.value);
      applied := array_append(applied,item.key);
    end if;
  end loop;

  prompt := poster_state#>'{modules,prompt,state,images}';
  for item in select * from jsonb_each_text(input_media) loop
    if item.key not in ('main','one','two') or coalesce(item.value,'') !~ '^[0-9a-f]{64}$'
      or not exists (select 1 from storage.objects o where o.bucket_id='central-posters'
        and o.name=(p->>'id') || '/' || item.value)
      or (item.key='main' and not coalesce(item.value in (prompt->>'overview',prompt->>'usage',prompt->>'inspiration'),false))
      or (item.key='two' and item.value is distinct from prompt->>'inspiration') then
      return jsonb_build_object('error','invalid');
    end if;
    if coalesce(poster_media->>item.key,'') <> '' then
      kept := array_append(kept,item.key);
    else
      poster_media := jsonb_set(poster_media,array[item.key],to_jsonb(item.value));
      applied := array_append(applied,item.key);
    end if;
  end loop;

  saved_revision := (loaded->>'revision')::bigint;
  if cardinality(applied)>0 then
    update central_poster_private.posters set
      state = poster_state || jsonb_build_object('values',poster_values,'media',poster_media),
      revision = revision+1, updated_at = now()
    where id=(p->>'id')::uuid and program='biomimicry-elementary'
    returning revision into saved_revision;
  end if;
  return jsonb_build_object('revision',saved_revision,'applied',applied,'kept',kept,
    'values',poster_values,'media',poster_media);
end $$;
revoke all on function public.biomimicry_poster_import(jsonb) from public, anon, authenticated;
grant execute on function public.biomimicry_poster_import(jsonb) to anon, authenticated;

notify pgrst,'reload schema';
commit;
