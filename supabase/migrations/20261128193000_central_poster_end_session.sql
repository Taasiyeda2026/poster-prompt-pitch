-- Idempotently revoke only the supplied, currently held student session.
begin;
create function public.central_poster_end_session(program_slug text, poster_id uuid, session_token text)
returns void language sql security definer set search_path = pg_catalog as $$
  delete from central_poster_private.sessions s
  using central_poster_private.posters p
  where p.id = $2 and p.program = $1 and s.poster_id = p.id
    and s.token_hash = central_poster_private.token_hash($3)
$$;
revoke all on function public.central_poster_end_session(text, uuid, text) from public;
grant execute on function public.central_poster_end_session(text, uuid, text) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
