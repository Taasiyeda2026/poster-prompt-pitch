begin;

-- A school can opt into a single shared logo without rewriting legacy assets.
create table if not exists central_poster_private.shared_school_logos (
  school_id bigint primary key references public.schools(id),
  image_hash text check(image_hash ~ '^[0-9a-f]{64}$')
);
alter table central_poster_private.shared_school_logos enable row level security;
revoke all on central_poster_private.shared_school_logos from public, anon, authenticated;

create or replace function central_poster_private.inherited_school_logo(school bigint)
returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare result jsonb;
begin
  select jsonb_build_object('logo',l.image_hash,'sourceProgram',l.program) into result
    from central_poster_private.school_logos l where l.school_id=school
    order by l.updated_at desc,l.program limit 1;
  if result is not null then return result; end if;
  if to_regclass('poster_private.school_logos') is not null then
    execute 'select jsonb_build_object(''logo'',image_hash,''legacy'',true)
       from poster_private.school_logos where school_id=$1'
      into result using school;
  end if;
  return coalesce(result,'{}'::jsonb);
end $$;
revoke all on function central_poster_private.inherited_school_logo(bigint) from public, anon, authenticated;

create or replace function public.poster_shared_school_logo(p_action text,p jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  source_program text := p->>'program';
  school bigint;
  image text := p->>'hash';
  scoped jsonb;
  existing text;
  selected_poster jsonb;
  actor public.users;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>4096 then
    return jsonb_build_object('error','invalid');
  end if;
  if p_action in ('poster_logo','poster_media') then
    if coalesce(p->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      return jsonb_build_object('error','invalid');
    end if;
    if source_program='spacetech' and to_regprocedure('public.spacetech_poster(text,jsonb)') is not null then
      selected_poster := public.spacetech_poster('load',p);
    else
      selected_poster := public.central_poster('load',p);
    end if;
    if not coalesce(selected_poster ? 'state',false) then return jsonb_build_object('error','denied'); end if;
    school := nullif(selected_poster->>'schoolId','')::bigint;
    select l.image_hash into existing from central_poster_private.shared_school_logos l where l.school_id=school;
    if p_action='poster_logo' then
      if not found then return '{}'::jsonb; end if;
      return jsonb_build_object('shared',true,'schoolId',school::text,'logo',existing);
    end if;
    if found and existing is not null and existing=image and school::text=p->>'schoolId' then
      return jsonb_build_object('allowed',true,'schoolId',school::text);
    end if;
    return jsonb_build_object('error','denied');
  end if;

  if auth.uid() is null then return jsonb_build_object('error','denied'); end if;
  if source_program='all' then
    select u.* into actor from public.users u where u.auth_user_id=auth.uid() and u.is_active
      and (select count(*) from public.users linked where linked.auth_user_id=auth.uid())=1;
    if not coalesce(actor.role::text in ('admin','operation_manager','activities_manager')
      or (actor.role::text='business_development_manager' and central_poster_private.has_global_poster_permission(actor)),false)
    then return jsonb_build_object('error','denied'); end if;
    select jsonb_build_object('schools',coalesce(jsonb_agg(
      jsonb_build_object('id',s.id::text,'name',s.school_name,'logo',null) order by s.school_name),'[]'))
      into scoped from public.schools s where exists (
        select 1 from public.activities a where a.school_id=s.id
          and (actor.role::text <> 'activities_manager' or central_poster_private.can_manage_activity(a,actor))
          and exists (select 1 from central_poster_private.program_activities pa
            join central_poster_private.program_rollout r using(program)
            where (r.cloud_enabled or r.program='spacetech')
              and central_poster_private.activity_in_scope(a,r.program))
      );
  elsif source_program='spacetech' and to_regprocedure('public.spacetech_school_logo(text,jsonb)') is not null then
    scoped := public.spacetech_school_logo('list','{}'::jsonb);
  else
    scoped := public.central_poster_school_logo('list',jsonb_build_object('program',source_program));
  end if;
  if not coalesce(scoped ? 'schools',false) then return jsonb_build_object('error','denied'); end if;
  if p_action='list' then
    return jsonb_build_object('schools',(
      select coalesce(jsonb_agg(item.value || jsonb_build_object(
        'authority',to_jsonb(s)->>'authority','institutionCode',to_jsonb(s)->>'semel_mosad')
        || case when l.school_id is not null then jsonb_build_object('logo',l.image_hash,'shared',true)
          when source_program='all' then central_poster_private.inherited_school_logo(s.id)
          else '{}'::jsonb end order by item.ordinality),'[]')
      from jsonb_array_elements(scoped->'schools') with ordinality item
      join public.schools s on s.id::text=item.value->>'id'
      left join central_poster_private.shared_school_logos l on l.school_id=s.id
    ));
  end if;
  if coalesce(p->>'schoolId','') !~ '^[1-9][0-9]{0,18}$' then return jsonb_build_object('error','invalid'); end if;
  school := (p->>'schoolId')::bigint;
  if not exists (select 1 from jsonb_array_elements(scoped->'schools') item where item->>'id'=school::text)
    then return jsonb_build_object('error','denied'); end if;
  if p_action='remove' then
    insert into central_poster_private.shared_school_logos values(school,null)
      on conflict(school_id) do update set image_hash=null;
    return jsonb_build_object('saved',true);
  end if;
  if coalesce(image,'') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','invalid'); end if;
  if p_action='set' and exists(select 1 from storage.objects o where o.bucket_id='central-posters'
      and o.name='schools/shared/'||school::text||'/'||image) then
    insert into central_poster_private.shared_school_logos values(school,image)
      on conflict(school_id) do update set image_hash=excluded.image_hash;
    return jsonb_build_object('saved',true);
  end if;
  if p_action='media' then
    if p->>'mode'='read' then
      select l.image_hash into existing from central_poster_private.shared_school_logos l where l.school_id=school;
      if found then
        if existing=image then return jsonb_build_object('allowed',true); end if;
      elsif source_program='all' then
        scoped := central_poster_private.inherited_school_logo(school);
        if scoped->>'logo'=image then
          return jsonb_build_object('allowed',true,'legacy',scoped->'legacy','sourceProgram',scoped->'sourceProgram');
        end if;
      end if;
    end if;
    if p->>'mode'='write' and central_poster_private.admit('shared-school-logo:'||school::text,3600,30)
      and (select count(*) from storage.objects o where o.bucket_id='central-posters'
        and o.name like 'schools/shared/'||school::text||'/%')<250 then
      return jsonb_build_object('allowed',true);
    end if;
  end if;
  return jsonb_build_object('error','denied');
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('error','invalid');
end $$;
revoke all on function public.poster_shared_school_logo(text,jsonb) from public, anon, authenticated;
grant execute on function public.poster_shared_school_logo(text,jsonb) to anon, authenticated;
notify pgrst,'reload schema';

commit;
