#!/usr/bin/env bash
# Measures ensure_instructor_code contention before and after the lockless read.
# Usage: instructor_code_lock_bench.sh   (local disposable database via PG* env,
# with supabase/tests/dashboard_fixture.sql and all migrations applied)
set -euo pipefail
case "${PGHOST:-}" in
  127.0.0.1|localhost|/*) ;;
  *) echo "Refusing to run outside a local database" >&2; exit 2 ;;
esac
root="$(cd "$(dirname "$0")/.." && pwd)"
old="$root/migrations/20261202230000_unified_instructor_codes_and_ai_shared_entry.sql"
new="$root/migrations/20261229101500_instructor_code_lockless_read.sql"
q() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
work="$(mktemp -d)"
cleanup() {
  q -f "$new"
  q <<'SQL'
do $$ begin
  if to_regclass('poster_private.instructor_codes') is not null then
    delete from poster_private.instructor_codes where user_id like 'bench-%';
  end if;
end $$;
delete from central_poster_private.instructor_codes where user_id like 'bench-%';
SQL
  rm -rf "$work"
}
trap cleanup EXIT

# Eight sessions start together, call the function and hold the transaction 100ms.
burst() {
  local user="$1" start pids=()
  rm -f "$work"/*
  start="$(q -c "select extract(epoch from clock_timestamp()) + 1")"
  for i in 1 2 3 4 5 6 7 8; do
    q > "$work/$i" <<SQL &
select pg_sleep_until(to_timestamp($start));
begin;
select set_config('bench.t0', extract(epoch from clock_timestamp())::text, true) \\g /dev/null
select central_poster_private.ensure_instructor_code('$user') || ' ' ||
  round((extract(epoch from clock_timestamp()) - current_setting('bench.t0')::numeric) * 1000, 2);
select pg_sleep(0.1);
commit;
SQL
    pids+=($!)
  done
  for pid in "${pids[@]}"; do wait "$pid"; done
  cat "$work"/* | awk 'NF==2 {codes[$1]=1; sum+=$2; if ($2>max) max=$2; n++}
    END {for (c in codes) k++; printf "calls=%d distinct_codes=%d total_wait=%.1fms max_wait=%.1fms\n", n, k, sum, max}'
}

q -c "select central_poster_private.ensure_instructor_code('bench-existing')" > /dev/null
sed -n '/^create or replace function central_poster_private.ensure_instructor_code/,/^revoke all on function central_poster_private.ensure_instructor_code/p' "$old" | q
echo "before: $(burst bench-existing)"
q -f "$new"
echo "after:  $(burst bench-existing)"
race="$(burst bench-new)"
echo "after, concurrent first allocation: $race"
[[ "$race" == calls=8\ distinct_codes=1\ * ]]
