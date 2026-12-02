begin;

alter function public.central_poster(text,jsonb) rename to central_poster_with_recovery;
alter function public.central_poster_with_recovery(text,jsonb) set schema central_poster_private;
revoke all on function central_poster_private.central_poster_with_recovery(text,jsonb) from public, anon, authenticated;

create function central_poster_private.group_link_key(poster central_poster_private.posters)
returns text language sql immutable set search_path=pg_catalog as $$
  select encode(sha256(convert_to('taasiyeda:group-link:v1:' || poster.id || ':' || poster.code, 'UTF8') || poster.ticket_hash), 'hex')
$$;
revoke all on function central_poster_private.group_link_key(central_poster_private.posters) from public, anon, authenticated;

create function public.central_poster(p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  result jsonb;
  instructor_code text;
  poster central_poster_private.posters;
  activities jsonb;
begin
  if p_action not in ('staff_create','entry_link','resume_short') then
    result := central_poster_private.central_poster_with_recovery(p_action,p);
    if p_action = 'manage' and result ? 'activities' then
      select coalesce(jsonb_agg(item.value || jsonb_build_object(
        'instructors',concat_ws(' · ',nullif(to_jsonb(a)->>'instructor_name',''),
          nullif(to_jsonb(a)->>'instructor_name_2',''))) order by item.ordinality),'[]')
        into activities
        from jsonb_array_elements(result->'activities') with ordinality item
        join public.activities a on a.row_id=item.value->>'id';
      return jsonb_set(result,'{activities}',activities);
    end if;
    return result;
  end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>2048 then
    return jsonb_build_object('error','invalid');
  end if;
  if p_action = 'staff_create' then
    if auth.uid() is null then return jsonb_build_object('error','denied'); end if;
    result := central_poster_private.central_poster_with_recovery('manage',jsonb_build_object('program',p->>'program'));
    instructor_code := result->>'code';
    if instructor_code is null or not exists (
      select 1 from jsonb_array_elements(result->'activities') activity where activity->>'id'=p->>'activityId'
    ) then return jsonb_build_object('error','denied'); end if;
    result := central_poster_private.central_poster_with_recovery('activities',
      jsonb_build_object('program',p->>'program','code',instructor_code,'ticket',p->>'ticket'));
    if result ? 'error' then return result; end if;
    return central_poster_private.central_poster_with_recovery('create',p);
  end if;

  if coalesce(p->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then return jsonb_build_object('error','invalid'); end if;
  if p_action = 'entry_link' then
    if auth.uid() is null then return jsonb_build_object('error','denied'); end if;
    result := central_poster_private.central_poster_with_recovery('load',p-'session');
    if not coalesce(result ? 'state',false) then return jsonb_build_object('error','denied'); end if;
  elsif coalesce(p->>'entryKey','') !~ '^[0-9a-f]{64}$' or coalesce(p->>'code','') !~ '^[0-9]{4}$' then
    return jsonb_build_object('error','invalid');
  end if;

  select x.* into poster from central_poster_private.posters x
   where x.id=(p->>'id')::uuid and x.program=p->>'program'
     and x.deleted_at is null and x.archived_at is null
   for share;
  if not found then return jsonb_build_object('error','denied'); end if;

  if p_action = 'entry_link' then
    return jsonb_build_object('entryKey',central_poster_private.group_link_key(poster),'pin',right(poster.code,4));
  end if;
  if central_poster_private.group_link_key(poster) is distinct from p->>'entryKey'
  then return jsonb_build_object('error','denied'); end if;
  if not central_poster_private.admit('short-resume:'||poster.id::text,60,10)
  then return jsonb_build_object('error','rate_limit'); end if;
  if right(poster.code,4) is distinct from p->>'code' then return jsonb_build_object('error','code'); end if;
  return central_poster_private.central_poster_with_recovery('resume',
    jsonb_build_object('program',poster.program,'code',poster.code,'session',p->>'session'));
end $$;
revoke all on function public.central_poster(text,jsonb) from public, anon, authenticated;
grant execute on function public.central_poster(text,jsonb) to anon, authenticated;
alter function public.central_poster_school_logo(text,jsonb) rename to central_poster_school_logo_scoped;
alter function public.central_poster_school_logo_scoped(text,jsonb) set schema central_poster_private;
revoke all on function central_poster_private.central_poster_school_logo_scoped(text,jsonb) from public, anon, authenticated;

create function public.central_poster_school_logo(p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb; schools jsonb;
begin
  result := central_poster_private.central_poster_school_logo_scoped(p_action,p);
  if p_action='list' and result ? 'schools' then
    select coalesce(jsonb_agg(item.value || jsonb_build_object(
      'authority',to_jsonb(s)->>'authority','institutionCode',to_jsonb(s)->>'semel_mosad')
      order by item.ordinality),'[]') into schools
    from jsonb_array_elements(result->'schools') with ordinality item
    join public.schools s on s.id::text=item.value->>'id';
    return jsonb_build_object('schools',schools);
  end if;
  return result;
end $$;
revoke all on function public.central_poster_school_logo(text,jsonb) from public, anon, authenticated;
grant execute on function public.central_poster_school_logo(text,jsonb) to authenticated;

notify pgrst,'reload schema';

commit;
