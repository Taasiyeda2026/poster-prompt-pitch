"""Assert SpaceTech/Premium season maps match approved live alignment."""
from __future__ import annotations

import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]


def main():
    premium = json.loads((REPO / 'app/programs/premium.json').read_text(encoding='utf-8'))
    space = json.loads((REPO / 'app/programs/spacetech.json').read_text(encoding='utf-8'))
    p = premium['activityMappingExample']
    assert p['ownership'] == 'approved'
    assert p['gefenNumbers'] == ['960', '52279']
    assert p['season']['byGefen']['960'] == ['regular']
    assert p['season']['byGefen']['52279'] == ['school_2027']
    assert 'school_2027' not in p['season']['byGefen']['960']
    s = space['activityMappingExample']
    assert set(s['season']['byGefen']['57651']) == {'regular', 'school_2027'}
    theme = premium['theme']
    assert theme['border-color'] == '#b0c4d8'
    assert theme['logo-frame-stroke'] == '#b0c4d8'
    assert theme['logo-frame-color'] == '#f3f6fa'
    print('PASS season map + Premium #78 theme defaults aligned to approved live data')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('FAIL', exc)
        sys.exit(1)
