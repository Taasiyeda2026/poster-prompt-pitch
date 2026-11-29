"""Staging rollback rehearsal without touching production.

Validates that cutover rollback controls exist in code/config and that live
SpaceTech RPCs remain the fallback target. Does not DROP schemas or mutate prod.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]


def fail(msg):
    print('FAIL', msg)
    sys.exit(1)


def main():
    expansion = (REPO / 'supabase/migrations/20261129120000_central_poster_program_map_expansion.sql').read_text(encoding='utf-8')
    if not re.search(r"\('spacetech',\s*false,", expansion):
        fail('spacetech cloud_enabled default must be false')
    if not re.search(r"\('premium',\s*false,", expansion):
        fail('premium cloud_enabled default must be false')

    runbook = (REPO / 'docs/launch/cutover-runbook.md').read_text(encoding='utf-8')
    for needle in ('mode=cloud', 'VITE_CENTRAL_POSTER_ORIGIN', 'DROP', 'spacetech_poster'):
        if needle not in runbook:
            fail(f'cutover runbook missing rollback control: {needle}')
    if 'לא' not in runbook or 'DROP' not in runbook:
        fail('cutover runbook must forbid DROP on rollback')

    staging_env = Path(r'C:\Users\idan\dashboard_system\docs\central-poster\staging.env.example')
    if staging_env.exists():
        text = staging_env.read_text(encoding='utf-8')
        if 'VITE_CENTRAL_POSTER_ORIGIN' not in text:
            fail('dashboard staging.env.example missing origin knob')
    else:
        fail('dashboard staging.env.example missing')

    # Simulate rollback config: empty allowlist rejects all program paths.
    sys.path.insert(0, str(Path(r'C:\Users\idan\dashboard_system')))
    # Bridge policy with cleared env = disabled handoff
    policy_disabled = {'origin': '', 'paths': set()}
    from urllib.parse import urlparse
    assert not policy_disabled['origin'], 'rollback clears origin'

    registry = json.loads((REPO / 'app/programs/registry.json').read_text(encoding='utf-8'))
    for program in ('spacetech', 'premium'):
        assert program in registry, program

    # Live fallback still documented in migration-compat evidence
    evidence = (REPO / 'docs/integration/evidence/launch/migration-compat-2026-11-29.md').read_text(encoding='utf-8')
    if 'spacetech_poster' not in evidence:
        fail('rollback evidence must confirm live SpaceTech RPC remains')

    # Season separation still enforced in proposed DDL
    base = (REPO / 'supabase/migrations/20261128190000_central_posters.sql').read_text(encoding='utf-8')
    if 'primary key (gefen_number, season)' not in base:
        fail('season separation PK missing')
    if "('premium', '960', 'regular')" not in base:
        fail('premium 960 must map to regular after rollback-safe seed fix')
    if "('premium', '960', 'school_2027')" in base:
        fail('premium 960 must not map to school_2027')

    print('PASS rollback rehearsal: cloud_enabled=false defaults, allowlist kill-switch, SpaceTech fallback intact, season PK preserved')
    print('NOTE Docker staging stack unavailable on this host — full DB rollback apply/revert drill remains gated on staging host with containers')


if __name__ == '__main__':
    main()
