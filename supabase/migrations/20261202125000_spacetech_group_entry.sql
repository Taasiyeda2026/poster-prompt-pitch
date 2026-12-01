begin;

-- Routes new entry actions through the existing SpaceTech authorization and data.
create function public.spacetech_group_entry(p_action text,p jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  result jsonb;
  instructor_code text;
  poster record;
  link_key text;
begin
  if to_regprocedure('public.spacetech_poster(text,jsonb)') is null then
    return jsonb_build_object('error','denied');
  end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>2048 then
    return jsonb_build_object('error','invalid');
  end if;
  if p_action='staff_create' then
    if auth.uid() is null then return jsonb_build_object('error','denied'); end if;
    result := public.spacetech_poster('manage','{}'::jsonb);
    instructor_code := result->>'code';
    if instructor_code is null or not exists (
      select 1 from jsonb_array_elements(result->'activities') activity where activity->>'id'=p->>'activityId'
    ) then return jsonb_build_object('error','denied'); end if;
    result := public.spacetech_poster('activities',jsonb_build_object('code',instructor_code,'ticket',p->>'ticket'));
    if result ? 'error' then return result; end if;
    return public.spacetech_poster('create',p);
  end if;

  if p_action not in ('entry_link','resume_short') or
    coalesce(p->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then return jsonb_build_object('error','invalid'); end if;

  if p_action='entry_link' then
    if auth.uid() is null then return jsonb_build_object('error','denied'); end if;
    result := public.spacetech_poster('load',p-'session');
    if not coalesce(result ? 'state',false) then return jsonb_build_object('error','denied'); end if;
  elsif coalesce(p->>'entryKey','') !~ '^[0-9a-f]{64}$' or coalesce(p->>'code','') !~ '^[0-9]{4}$' then
    return jsonb_build_object('error','invalid');
  end if;
  select x.* into poster from poster_private.posters x
    where x.id=(p->>'id')::uuid and x.deleted_at is null and x.archived_at is null for share;
  if not found then return jsonb_build_object('error','denied'); end if;
  link_key := encode(sha256(convert_to('taasiyeda:spacetech-link:v1:'||poster.id||':'||poster.code,'UTF8')||poster.ticket_hash),'hex');
  if p_action='entry_link' then
    return jsonb_build_object('entryKey',link_key,'pin',right(poster.code,4));
  end if;
  if link_key is distinct from p->>'entryKey' then return jsonb_build_object('error','denied'); end if;
  if not central_poster_private.admit('spacetech-short-resume:'||poster.id::text,60,10)
  then return jsonb_build_object('error','rate_limit'); end if;
  if right(poster.code,4) is distinct from p->>'code'
  then return jsonb_build_object('error','code'); end if;
  return public.spacetech_poster('resume',jsonb_build_object('code',poster.code,'session',p->>'session'));
end $$;
revoke all on function public.spacetech_group_entry(text,jsonb) from public, anon, authenticated;
grant execute on function public.spacetech_group_entry(text,jsonb) to anon, authenticated;
notify pgrst,'reload schema';

commit;
