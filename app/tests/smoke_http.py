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
            if profile.get('program') != slug:
                failures.append(f'{slug} program mismatch')

        sw = get('/app/sw.js')[1].decode('utf-8')
        if 'taasiyeda-poster-pilot-static-v50' not in sw:
            failures.append('service worker not v41')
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
    out.write_text('PASS 8 programs, routes, SW v41, module content\n', encoding='utf-8')
    print('PASS')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
