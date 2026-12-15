-- Aggregate only. Simulate the existing load and candidate manage projections, without issuing tickets.
with audit as (
  select program, state, state#>>'{values,poster-students}' previous,
    (central_poster_private.poster_info(x) || jsonb_build_object('state',state))->'state' loaded,
    (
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
  ) proposed
  from central_poster_private.posters x
  where archived_at is null and deleted_at is null
)
select program, count(*) active,
  count(*) filter (where state#>>'{values,poster-project}' <> '') projects,
  count(*) filter (where jsonb_array_length(state->'participants')>0) rosters,
  count(*) filter (where coalesce(proposed,'')<>'') named,
  count(*) filter (where state->'modules'<>'{}'::jsonb) modules,
  count(*) filter (where state->'media'<>'{}'::jsonb) media,
  count(*) filter (where coalesce(previous,'')='' and coalesce(proposed,'')<>'') recovered,
  count(*) filter (where coalesce(previous,'')<>coalesce(proposed,'')) changed,
  count(*) filter (where exists (
    select from jsonb_array_elements_text(state->'participants') entry cross join lateral regexp_split_to_table(entry,'[,،;\n]+') n
    where btrim(n)<>'' and not (btrim(n)=any(string_to_array(coalesce(proposed,''),', ')))
  )) missing,
  count(*) filter (where loaded is distinct from state) state_mismatches
from audit group by program order by program;
