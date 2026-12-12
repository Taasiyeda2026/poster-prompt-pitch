"""HTTP smoke checks without a browser — routing, configs, module content."""
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
PORT = 8061
BASE = f'http://127.0.0.1:{PORT}'


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=5) as response:
        return response.status, response.read()


def main():
    proc = subprocess.Popen([sys.executable, str(REPO / 'app' / 'serve.py'), '--port', str(PORT)], cwd=str(REPO))
    time.sleep(0.7)
    failures = []
    try:
        checks = [
            ('/app/', 200),
            ('/app/programs/registry.json', 200),
            ('/app/spacetech/', 200),
            ('/app/premium/', 200),
            ('/app/spacetech/research/', 200),
            ('/app/spacetech/prompt/', 200),
            ('/app/spacetech/presentation/', 200),
            ('/app/premium/pitch/', 200),
            ('/app/rokhim-olam/', 200),
            ('/app/artificial-intelligence/', 200),
            ('/app/applied-ai/', 200),
            ('/app/portzot-derech/hub/', 200),
            ('/app/biomimicry-elementary/', 200),
            ('/app/modules/content/spacetech/research.json', 200),
            ('/app/modules/content/premium/pitch.json', 200),
            ('/app/sw.js', 200),
            ('/central-bridge/', 200),
        ]
        for path, expected in checks:
            try:
                status, body = get(path)
                if status != expected:
                    failures.append(f'{path} status {status}')
                elif path.endswith('.json'):
                    json.loads(body.decode('utf-8'))
            except Exception as error:
                failures.append(f'{path} {error}')

        _, registry_body = get('/app/programs/registry.json')
        registry = json.loads(registry_body.decode('utf-8'))
        if len(registry) != 8:
            failures.append(f'registry size {len(registry)}')
        for slug, entry in registry.items():
            if not entry.get('profile'):
                failures.append(f'{slug} missing profile')
                continue
            _, profile_body = get('/app/programs/' + entry['profile'])
            profile = json.loads(profile_body.decode('utf-8'))
            template_slug = Path(entry['profile']).stem
            if profile.get('program') != template_slug or profile.get('schemaVersion') != 1:
                failures.append(f'{slug} template mismatch')
            if entry.get('identity'):
                _, identity_body = get('/app/programs/' + entry['identity'])
                identity = json.loads(identity_body.decode('utf-8'))
                if identity.get('program') != slug or identity.get('schemaVersion') != 1:
                    failures.append(f'{slug} identity mismatch')
                if slug == 'applied-ai' and not identity.get('backgrounds'):
                    failures.append(f'{slug} independent gallery missing')
            elif profile.get('program') != slug:
                failures.append(f'{slug} program mismatch')

        sw = get('/app/sw.js')[1].decode('utf-8')
        cache_line = next((line for line in sw.splitlines() if line.startswith("const CACHE = '")), '')
        cache_name = cache_line.split("'", 2)[1] if cache_line.count("'") >= 2 else ''
        cache_prefix = 'taasiyeda-poster-pilot-static-v'
        if not cache_name.startswith(cache_prefix) or not cache_name[len(cache_prefix):].isdigit():
            failures.append('service worker cache version missing or invalid')
    finally:
        proc.terminate()
        proc.wait(timeout=5)

    out = REPO / 'docs' / 'integration' / 'evidence' / 'phase-4' / 'smoke-http.log'
    out.parent.mkdir(parents=True, exist_ok=True)
    if failures:
        out.write_text('FAIL\n' + '\n'.join(failures) + '\n', encoding='utf-8')
        print('FAIL')
        for item in failures:
            print(item)
        return 1
    out.write_text('PASS 8 programs, routes, versioned SW cache, module content\n', encoding='utf-8')
    print('PASS')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
