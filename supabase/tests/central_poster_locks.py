"""Run with Python 3.10+, Docker and psycopg[binary]. Uses only a new local PG17."""

import math
import secrets
import statistics
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from pathlib import Path
from uuid import uuid4

import psycopg
from psycopg.types.json import Jsonb

ROOT = Path(__file__).resolve().parents[1]
UP = ROOT / "migrations/20261217085750_central_poster_read_lock_isolation.sql"
DOWN = ROOT / "rollback/central_poster_read_lock_isolation.sql"
BIO = "biomimicry-elementary"


def docker(*args, data=None):
    return subprocess.check_output(["docker", *args], input=data, text=True).strip()


@contextmanager
def fixture():
    password = secrets.token_hex(16)
    cid = docker(
        "run",
        "--rm",
        "-d",
        "-e",
        f"POSTGRES_PASSWORD={password}",
        "-p",
        "127.0.0.1::5432",
        "postgres:17-alpine",
    )
    try:
        port = int(docker("port", cid, "5432/tcp").split(":")[-1])

        def connect():
            return psycopg.connect(
                host="127.0.0.1",
                port=port,
                dbname="postgres",
                user="postgres",
                password=password,
                autocommit=True,
            )

        for _ in range(100):
            try:
                with connect():
                    break
            except psycopg.OperationalError:
                time.sleep(0.1)
        else:
            raise RuntimeError("disposable PostgreSQL did not start")
        # The fixture and all earlier migrations must be applied in order.
        files = [ROOT / "tests/dashboard_fixture.sql"]
        files.extend(sorted(p for p in UP.parent.glob("*.sql") if p.name < UP.name))
        docker(
            "exec",
            "-i",
            cid,
            "psql",
            "-Xq",
            "-U",
            "postgres",
            "-v",
            "ON_ERROR_STOP=1",
            data="\n".join(p.read_text() for p in files),
        )
        yield connect
    finally:
        docker("stop", "-t", "2", cid)


def rpc(conn, action, payload, module=False):
    sql = (
        "select public.biomimicry_project_module(%s,%s)"
        if module
        else "select public.central_poster(%s,%s)"
    )
    return conn.execute(sql, (action, Jsonb(payload))).fetchone()[0]


def staff(conn, employee):
    conn.execute("set role authenticated")
    conn.execute(
        "select set_config('request.jwt.claim.sub',%s,false)",
        (f"00000000-0000-0000-0000-{employee:012}",),
    )
    return conn


def seed(db, instructor):
    # Enable all mappings only in this container, including dormant candidates.
    db.execute("""update central_poster_private.program_rollout set cloud_enabled=true,
        modules=modules || '{"poster":true,"research":true,"product":true,"prompt":true,"pitch":true}'""")
    rows = db.execute("""select program,min(gefen_number)
        from central_poster_private.program_activities where season='school_2027'
        group by program order by program""").fetchall()
    assert len(rows) == 8
    posters = {}
    for program, number in rows:
        db.execute(
            """insert into public.activities
            (row_id,emp_id,emp_id_2,school_id,school,gefen_number)
            values (%s,101,'102',1,'Fixture',%s)""",
            ("test-" + program, number),
        )
        session = secrets.token_hex(32)
        created = rpc(
            instructor,
            "staff_create",
            {
                "program": program,
                "activityId": "test-" + program,
                "requestId": str(uuid4()),
                "ticket": secrets.token_hex(32),
                "session": session,
                "participants": [],
            },
        )
        assert "id" in created, (program, created.get("error"))
        posters[program] = {"id": created["id"], "session": session, "program": program}
    return posters


def snapshot(db):
    return db.execute("""select p.oid,pg_get_functiondef(p.oid),p.proowner,p.proacl,p.proconfig
        from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname in ('central_poster_private','poster_sandbox_private','poster_private')
        or (n.nspname='public' and p.proname like '%poster%') order by p.oid""").fetchall()


def save(poster, revision, value):
    return dict(poster, revision=revision, state={"values": {"title": value}, "media": {}})


def module_request(poster, name, value, revision=0):
    return dict(
        poster, module=name, state={"answer": value}, status="in_progress", revision=revision
    )


def benchmark(db, writer, readers, poster, patched, rounds=3):
    """The writer completes the actual save RPC but holds its transaction open."""
    elapsed = []
    for _ in range(rounds):
        previous = rpc(writer, "load", poster)
        barrier = threading.Barrier(len(readers) + 1, timeout=10)

        def load(reader, barrier=barrier):
            barrier.wait()
            start = time.monotonic()
            result = rpc(reader, "load", poster)
            return result, 1000 * (time.monotonic() - start)

        with ThreadPoolExecutor(len(readers)) as pool:
            with writer.transaction():
                saved = rpc(writer, "save", save(poster, previous["revision"], str(uuid4())))
                assert saved["revision"] == previous["revision"] + 1
                futures = [pool.submit(load, r) for r in readers]
                barrier.wait()
                time.sleep(0.5)
                waiting = db.execute(
                    """select count(*) from pg_stat_activity
                    where pid=any(%s) and wait_event_type='Lock'""",
                    ([r.info.backend_pid for r in readers],),
                ).fetchone()[0]
                assert waiting == (0 if patched else len(readers)), waiting
                assert all(f.done() == patched for f in futures)
            for f in futures:
                result, ms = f.result()
                assert result["revision"] == (previous if patched else saved)["revision"]
                if patched:
                    assert result["state"] == previous["state"]
                assert result["recoveryKey"] == previous["recoveryKey"]
                elapsed.append(ms)
        assert rpc(readers[0], "load", poster)["revision"] == saved["revision"]
    print(
        f"{len(elapsed)} reads, lock waits per round={waiting}, "
        f"median={statistics.median(elapsed):.2f}ms "
        f"p95={sorted(elapsed)[math.ceil(0.95 * len(elapsed)) - 1]:.2f}ms"
    )


def timeout_probe(writer, reader, poster, patched):
    # Match anon's 3s budget on just this transaction. The writer is still open
    # when the SELECT returns (or the server cancels it).
    previous = rpc(reader, "load", poster)
    with writer.transaction(force_rollback=True):
        result = rpc(writer, "save", save(poster, previous["revision"], "uncommitted"))
        assert result["revision"] == previous["revision"] + 1
        try:
            with reader.transaction():
                reader.execute("set local statement_timeout = '3s'")
                start = time.monotonic()
                result = rpc(reader, "load", poster)
                assert patched and result == previous
                print(f"read under held save in {1000 * (time.monotonic() - start):.2f}ms")
        except psycopg.errors.QueryCanceled as exc:
            assert not patched and exc.sqlstate == "57014"
            print("reproduced 57014 on blocked read")
    assert rpc(reader, "load", poster) == previous


def competing_writes(db, instructor, second, student, poster):
    # No session in staff requests. They must pass the actual activity checks.
    as_staff = {k: v for k, v in poster.items() if k != "session"}
    old = rpc(student, "load", poster)
    rev = old["revision"]
    barrier = threading.Barrier(3, timeout=10)

    def race(c, target, value):
        barrier.wait()
        return rpc(c, "save", save(target, rev, value))

    with ThreadPoolExecutor(3) as pool:
        results = list(
            pool.map(
                race,
                [instructor, second, student],
                [as_staff, as_staff, poster],
                ["one", "two", "three"],
            )
        )
        assert sum(r.get("error") == "conflict" for r in results) == 2
        (winner,) = [i for i, r in enumerate(results) if r.get("revision") == rev + 1]
        current = rpc(student, "load", poster)
        assert current["state"]["values"]["title"] == ["one", "two", "three"][winner]

        def blocked(c, action, payload, module=False):
            future = pool.submit(rpc, c, action, payload, module)
            for _ in range(150):
                if db.execute(
                    "select cardinality(pg_blocking_pids(%s))>0", (c.info.backend_pid,)
                ).fetchone()[0]:
                    return future
                time.sleep(0.01)
            raise AssertionError(f"{action} did not wait for the writer")

        with instructor.transaction():
            assert (
                rpc(instructor, "save", module_request(as_staff, "research", "new"), True)[
                    "revision"
                ]
                == 1
            )
            change = save(poster, rev + 1, "merged")
            change["state"]["modules"] = {"forged": {}}
            pending = blocked(student, "save", change)
            # A genuine module read still sees the last committed state.
            assert rpc(second, "read", dict(as_staff, module="research"), True)["revision"] == 0
        assert pending.result()["revision"] == rev + 2

        with student.transaction():
            assert (
                rpc(student, "save", module_request(poster, "product", "p"), True)["revision"] == 1
            )
            sibling = blocked(second, "save", module_request(as_staff, "prompt", "q"), True)
            stale = blocked(instructor, "save", module_request(as_staff, "product", "stale"), True)
        assert sibling.result()["revision"] == 1
        assert stale.result()["error"] == "conflict"

        with instructor.transaction():
            assert rpc(instructor, "save", save(as_staff, rev + 2, "final"))["revision"] == rev + 3
            pitch = blocked(student, "save", module_request(poster, "pitch", "pitch"), True)
            submit = blocked(second, "submit", dict(as_staff, revision=rev + 2))
        assert pitch.result()["revision"] == 1
        assert submit.result()["error"] == "conflict"
        state = rpc(student, "load", poster)["state"]
        assert state["values"]["title"] == "final"
        assert {k: v["state"]["answer"] for k, v in state["modules"].items()} == {
            "research": "new",
            "product": "p",
            "prompt": "q",
            "pitch": "pitch",
        }
    print("PASS concurrent writers, module merges in both orders, stale submit and conflicts")


def main():
    with fixture() as connect, ExitStack() as stack:

        def client():
            return stack.enter_context(connect())

        db = client()
        a, b, other = [staff(client(), i) for i in (101, 102, 103)]
        student = client()
        student.execute("set role anon")
        posters = seed(db, a)
        p = posters[BIO]
        target = {"program": BIO, "id": p["id"]}
        readers = [staff(client(), 101 + i % 2) for i in range(10)]
        before = snapshot(db)
        print("before")
        benchmark(db, a, readers, target, False)
        timeout_probe(a, student, p, False)
        db.execute(UP.read_text())
        db.execute(UP.read_text())
        after = snapshot(db)
        assert len(after) == len(before)
        assert sum(x[1] != y[1] for x, y in zip(before, after)) == 3
        assert all(x[0] == y[0] and x[2:] == y[2:] for x, y in zip(before, after))
        print("after")
        benchmark(db, a, readers, target, True)
        timeout_probe(a, student, p, True)
        competing_writes(db, a, b, student, p)
        for action in ("load", "save", "submit"):
            for c in (other, student):
                assert rpc(c, action, save(target, 0, "denied"))["error"] == "denied"
        assert rpc(a, "save", save(dict(target, id="bad"), 0, "x"))["error"] == "invalid"
        for program, payload in posters.items():
            old = rpc(student, "load", payload)
            req = save(payload, old["revision"], "fixture")
            saved = rpc(student, "save", req)
            assert saved["revision"] == old["revision"] + 1, program
            assert rpc(student, "save", req)["revision"] == saved["revision"]
            receipt = dict(payload, revision=saved["revision"])
            assert rpc(student, "submit", receipt)["submittedAt"]
            restored = rpc(student, "load", payload)
            assert restored["recoveryKey"] == old["recoveryKey"]
            assert restored["state"]["values"]["title"] == "fixture"
        print("PASS permissions, 8 central mappings, retry, submit, recovery")
        data = rpc(student, "load", p)
        db.execute(DOWN.read_text())
        db.execute(DOWN.read_text())
        assert snapshot(db) == before
        assert rpc(student, "load", p) == data
        print("rollback")
        benchmark(db, a, readers, target, False, 1)
        db.execute(UP.read_text())
        assert snapshot(db) == after
        print("PASS definitions, OIDs, ACLs, settings, data and reapply")


if __name__ == "__main__":
    main()
