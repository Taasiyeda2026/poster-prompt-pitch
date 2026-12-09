"""Verify the live routes, rollout state and network boundary for Biomimicry."""

import json
import os
import re
from urllib.error import HTTPError
from urllib.request import Request, urlopen

CATALOG_ORIGIN = 'https://taasiyeda.work'
CATALOG = CATALOG_ORIGIN + '/Biomimicry/'
POSTER_ORIGIN = 'https://taasiyeda2026.github.io'
POSTER = POSTER_ORIGIN + '/poster-prompt-pitch/app/'


def request(url, method='GET', headers=None, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    try:
        with urlopen(Request(url, data=data, headers=headers or {}, method=method), timeout=20) as response:
            assert response.url == url, (url, response.url)
            return response.status, response.headers, response.read()
    except HTTPError as error:
        return error.code, error.headers, error.read()


def get(url):
    status, _, body = request(url)
    assert status == 200, (url, status)
    return body


def check_cors(url, origin, method, names):
    status, headers, _ = request(url, 'OPTIONS', {
        'Origin': origin,
        'Access-Control-Request-Method': method,
        'Access-Control-Request-Headers': ','.join(names),
    })
    allowed = headers.get('Access-Control-Allow-Origin')
    assert status in (200, 204) and allowed in ('*', origin), (url, origin, status, allowed)
    methods = {item.strip().upper() for item in headers.get('Access-Control-Allow-Methods', '').split(',')}
    fields = {item.strip().lower() for item in headers.get('Access-Control-Allow-Headers', '').split(',')}
    assert method in methods or '*' in methods, (url, origin, methods)
    assert set(names) <= fields or '*' in fields, (url, origin, fields)


def main(phase):
    active = phase == 'active'
    for path in ('index.html', 'research.html', 'organism.html?id=frog'):
        get(CATALOG + path)
    config = get(CATALOG + 'js/core/research-config.js').decode()
    assert re.search(r'\benabled:\s*' + str(active).lower() + r'\b', config)
    assert POSTER in config
    profile = json.loads(get(POSTER + 'programs/biomimicry-elementary.json'))
    assert profile['projectWorkspace']['enabled'] is active
    for path in ('biomimicry-elementary/', 'biomimicry-elementary/product/',
                 'biomimicry-elementary/prompt/', 'biomimicry-elementary/pitch/'):
        get(POSTER + path)
    print(f'PASS published catalog and poster routes, phase {phase}')

    image = CATALOG + 'images/near-home/frog.webp'
    status, headers, body = request(image, headers={'Origin': POSTER_ORIGIN})
    assert status == 200 and body.startswith(b'RIFF') and body[8:12] == b'WEBP'
    assert headers.get('Access-Control-Allow-Origin') in ('*', POSTER_ORIGIN), (image, headers.get('Access-Control-Allow-Origin'))
    print('PASS catalog organism image is readable from the poster origin')

    runtime = json.loads(get(POSTER + 'cloud-runtime.json'))
    supabase = runtime['url'].rstrip('/')
    assert supabase == 'https://szinlhjuwyiyszdpsdop.supabase.co'
    fixture_id = '00000000-0000-4000-8000-000000000000'
    for origin in (CATALOG_ORIGIN, POSTER_ORIGIN):
        for rpc in ('central_poster', 'biomimicry_project_module'):
            check_cors(supabase + '/rest/v1/rpc/' + rpc, origin, 'POST', ('apikey', 'content-type'))
        status, headers, body = request(supabase + '/rest/v1/rpc/biomimicry_project_module', 'POST', {
            'Origin': origin, 'apikey': runtime['publishableKey'], 'Content-Type': 'application/json',
        }, {'p_action': 'read', 'p': {'id': fixture_id, 'program': 'biomimicry-elementary', 'module': 'research'}})
        assert status == 200 and json.loads(body) == {'error': 'denied'}, (origin, status)
        assert headers.get('Access-Control-Allow-Origin') in ('*', origin)
    print('PASS Supabase RPC CORS and unauthenticated denial from both origins')

    media = supabase + '/functions/v1/central-poster-media'
    check_cors(media, POSTER_ORIGIN, 'PUT', ('apikey', 'content-type', 'x-poster-session'))
    image_query = '&id=' + fixture_id + '&image=' + ('a' * 64)
    for suffix in ('program=premium', 'program=biomimicry-elementary&project=1'):
        status, headers, _ = request(media + '?' + suffix + image_query,
                                     headers={'Origin': POSTER_ORIGIN, 'apikey': runtime['publishableKey']})
        assert status == 403 and headers.get('Access-Control-Allow-Origin') == POSTER_ORIGIN, status
    print('PASS private poster and project-media routes deny unauthenticated reads')


if __name__ == '__main__':
    main(os.environ['BIOMIMICRY_PHASE'])
