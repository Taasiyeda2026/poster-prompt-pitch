"""Negative permission / isolation checks for central poster configs and contracts.

Runs without production credentials. Validates that program maps, module gates,
and allowlisted bridge paths cannot be widened from client-visible JSON alone.
"""
from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
EVIDENCE = REPO / 'docs' / 'integration' / 'evidence' / 'phase-4'
EVIDENCE.mkdir(parents=True, exist_ok=True)
LOG = EVIDENCE / 'security-permissions.log'

EXPECTED_GEFEN = {
    'spacetech': {'57651'},
    'premium': {'960', '52279'},
    'portzot-derech': {'3604', '67861'},
    'rokhim-olam': {'46091'},
    'biomimicry-elementary': {'6089'},
    'biomimicry-middle': {'53828'},
    'artificial-intelligence': {'9545'},
    'applied-ai': {'53819'},
}


def log(line: str) -> None:
    stamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    text = f'{stamp} {line}'
    print(text)
    with LOG.open('a', encoding='utf-8') as handle:
        handle.write(text + '\n')


def fail(message: str, failures: list[str]) -> None:
    failures.append(message)
    log('FAIL ' + message)


def main() -> int:
    failures: list[str] = []
    registry = json.loads((REPO / 'app' / 'programs' / 'registry.json').read_text(encoding='utf-8'))
    if set(registry) != set(EXPECTED_GEFEN):
        fail(f'registry programs mismatch: {sorted(registry)}', failures)

    for slug, entry in registry.items():
        profile_name = entry.get('profile')
        if not profile_name:
            fail(f'{slug} missing profile', failures)
            continue
        profile = json.loads((REPO / 'app' / 'programs' / profile_name).read_text(encoding='utf-8'))
        if entry.get('identity'):
            identity = json.loads((REPO / 'app' / 'programs' / entry['identity']).read_text(encoding='utf-8'))
            if set(identity) - {'backgrounds'} != {'schemaVersion', 'program', 'activityMappingExample', 'brand', 'translations'}:
                fail(f'{slug} identity must only override program metadata', failures)
            if entry['profile'] != registry['artificial-intelligence']['profile']:
                fail(f'{slug} must share the AI poster template', failures)
            profile = {**profile, **identity}
        if profile.get('program') != slug:
            fail(f'{slug} program field mismatch', failures)
        gefen = set(profile.get('activityMappingExample', {}).get('gefenNumbers') or [])
        if gefen != EXPECTED_GEFEN[slug]:
            fail(f'{slug} gefen {gefen} != {EXPECTED_GEFEN[slug]}', failures)
        modules = profile.get('modules') or {}
        if profile.get('status') == 'awaiting-source-content':
            if any(modules.values()):
                fail(f'{slug} awaiting content but modules enabled', failures)
            if profile.get('questions'):
                fail(f'{slug} invented questions present', failures)
            log(f'PASS {slug} scaffold stays inert')
            continue
        if not modules.get('poster') and slug in {'spacetech', 'premium'}:
            fail(f'{slug} poster must be enabled', failures)
        for module_id, enabled in modules.items():
            if not enabled:
                continue
            if module_id == 'poster':
                continue
            ref = (profile.get('moduleContent') or {}).get(module_id)
            if not ref:
                fail(f'{slug}.{module_id} enabled without moduleContent', failures)
                continue
            path = REPO / 'app' / ref
            if not path.is_file():
                fail(f'{slug}.{module_id} missing content file {ref}', failures)
            else:
                content = json.loads(path.read_text(encoding='utf-8'))
                if content.get('schemaVersion') != 1:
                    fail(f'{slug}.{module_id} bad schemaVersion', failures)
        log(f'PASS {slug} config isolation fields')

    migration = (REPO / 'supabase' / 'migrations' / '20261128190000_central_posters.sql').read_text(encoding='utf-8')
    if 'central_poster_private' not in migration:
        fail('central schema missing from migration', failures)
    if re.search(r'grant\s+all\s+on\s+schema\s+central_poster_private\s+to\s+(anon|authenticated)', migration, re.I):
        fail('migration grants broad schema access to anon/authenticated', failures)
    if 'as restrictive' not in migration.lower():
        fail('storage restrictive policy missing', failures)
    log('PASS migration keeps private schema / restrictive storage posture')

    bridge = (REPO / 'app' / 'bridges' / 'course-entry.js').read_text(encoding='utf-8')
    if 'returnUrl' in bridge and 'never navigate using a free returnUrl' not in bridge:
        fail('course-entry allows free returnUrl navigation', failures)
    for slug in EXPECTED_GEFEN:
        if slug not in bridge:
            fail(f'course-entry missing {slug}', failures)
    log('PASS course-entry allowlist covers eight programs')

    sw = (REPO / 'app' / 'sw.js').read_text(encoding='utf-8')
    if 'taasiyeda-poster-pilot-static-v53' not in sw:
        fail('service worker cache name not v53', failures)
    if 'Authorization' not in sw:
        fail('service worker does not skip Authorization requests', failures)
    log('PASS service worker cache isolation heuristics')

    if failures:
        log(f'DONE with {len(failures)} failures')
        return 1
    log('DONE all security/permissions static checks passed')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
