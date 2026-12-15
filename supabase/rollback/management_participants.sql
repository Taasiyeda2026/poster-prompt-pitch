-- Reverse only the exact projection installed by 20261215133000.
-- Only change the projection inside the existing scoped query. Keep the
-- function OID, grants, search path, activity checks and legacy text contract.
do $patch$
declare
  target regprocedure;
  source text;
  old_projection text := $old$'participants', x.state#>>'{values,poster-students}'$old$;
  new_projection text := $new$'participants', (
    select string_agg(member, ', ' order by first_seen)
    from (
      select btrim(name, E' \t\r\n') member, min(array[pos,part]) first_seen
      from jsonb_array_elements_text(
        (case when jsonb_typeof(x.state->'participants')='array'
              then x.state->'participants'
              when jsonb_typeof(x.state->'participants')='string' then jsonb_build_array(x.state->'participants')
              else '[]'::jsonb end)
        || jsonb_build_array(x.state#>>'{values,poster-students}')
        || coalesce((select jsonb_agg(v.value order by length(v.key), v.key)
          from jsonb_each_text(x.state->'values') v where v.key ~ '^student[0-9]+$'), '[]'::jsonb)
      ) with ordinality as roster(raw_name,pos)
      cross join lateral regexp_split_to_table(raw_name, '[,،;\n]+') with ordinality as split(name,part)
      where btrim(name, E' \t\r\n') <> ''
      group by btrim(name, E' \t\r\n')
    ) members
  )$new$;
begin
  foreach target in array array[
    'central_poster_private.central_poster_before_biomimicry(text,jsonb)'::regprocedure,
    coalesce(to_regprocedure('poster_sandbox_private.spacetech_poster_before_sandbox(text,jsonb)'),
             to_regprocedure('public.spacetech_poster(text,jsonb)'))
  ] loop
    continue when target is null;
    source := pg_get_functiondef(target);
    continue when strpos(source,old_projection)>0 and strpos(source,new_projection)=0;
    if cardinality(string_to_array(source,new_projection)) <> 2 then
      raise exception 'Unexpected management projection in %', target;
    end if;
    execute replace(source,new_projection,old_projection);
  end loop;
end
$patch$;
