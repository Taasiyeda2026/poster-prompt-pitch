"""Smoke the engine under a GitHub Pages-like /{repo}/app/ static prefix."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

REPO = Path(__file__).resolve().parents[2]
PORT = 8091
PREFIX = '/poster-prompt-pitch'
BASE = f'http://127.0.0.1:{PORT}{PREFIX}/app'


def get(path: str):
    with urllib.request.urlopen(BASE + path, timeout=5) as response:
        return response.status, response.read()


def main():
    proc = subprocess.Popen(
        [sys.executable, str(REPO / 'scripts' / 'serve_pages_like.py'), '--port', str(PORT), '--quiet'],
        cwd=str(REPO),
    )
    time.sleep(0.8)
    failures = []
    try:
        for path in (
            '/',
            '/spacetech/',
            '/premium/',
            '/spacetech/research/',
            '/premium/pitch/',
            '/programs/registry.json',
            '/sw.js',
            '/core/base-path.js',
        ):
            try:
                status, _ = get(path)
                if status != 200:
                    failures.append(f'{path} -> {status}')
            except urllib.error.HTTPError as error:
                failures.append(f'{path} -> {error.code}')
            except Exception as error:
                failures.append(f'{path} -> {error}')

        sw = get('/sw.js')[1].decode('utf-8')
        cache_line = next((line for line in sw.splitlines() if line.startswith("const CACHE = '")), '')
        cache_name = cache_line.split("'", 2)[1] if cache_line.count("'") >= 2 else ''
        cache_prefix = 'taasiyeda-poster-pilot-static-v'
        if not cache_name.startswith(cache_prefix) or not cache_name[len(cache_prefix):].isdigit():
            failures.append('SW cache version missing or invalid')
        if "'/app/core/editor.js'" in sw or '"/app/core/editor.js"' in sw:
            failures.append('SW still hardcodes /app/ asset paths')

        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
            page = browser.new_page()
            js_errors = []
            page.on('pageerror', lambda exc: js_errors.append(str(exc)))
            missing = []
            page.on('response', lambda res: missing.append(res.url) if res.status == 404 else None)

            page.goto(f'{BASE}/')
            expect(page.locator('#program-nav')).to_be_visible(timeout=15000)
            expect(page.locator('#management-toggle')).to_be_visible()
            expect(page.locator('#management-panel')).to_be_hidden()
            expect(page.locator('#management-note')).to_have_count(0)
            dimensions = page.evaluate("""() => { const p=document.querySelector('#management-panel'); p.hidden=false; const c=document.querySelector('#management-courses'); const b=document.createElement('button'); b.className='program-card'; c.append(b); const widths=[b.getBoundingClientRect().width,...Array.from(p.querySelectorAll('#management-back,#management-exit'),x=>x.getBoundingClientRect().width)]; b.remove(); p.hidden=true; return widths; }""")
            assert 0 < dimensions[0] <= 210, dimensions
            assert dimensions[1] == dimensions[2] and dimensions[1] > 0, dimensions
            page.locator('[data-lang=ar]').click()
            expect(page.locator('#management-toggle')).to_have_text('الإدارة')
            page.locator('[data-lang=he]').click()
            expect(page.locator('#management-toggle')).to_have_text('ניהול')
            # All 8 course cards link directly to each course's research hub with no secondary tool picker.
            expect(page.locator('#module-panel')).to_have_count(0)
            expect(page.locator('#module-row')).to_have_count(0)
            expect(page.locator('#program-nav a.program-card')).to_have_count(8)
            for program in ['spacetech','premium','rokhim-olam','biomimicry-elementary','biomimicry-middle','artificial-intelligence','applied-ai']:
                card = page.locator(f'#program-nav a.program-card[data-program="{program}"]')
                href = card.get_attribute('href')
                assert f'/{program}/hub/' in href and 'mode=cloud' in href and 'lang=he' in href, (program, href)
            portzot_card = page.locator('#program-nav a.program-card[data-program="portzot-derech"]')
            portzot_href = portzot_card.get_attribute('href')
            assert '/portzot-derech/hub/' in portzot_href and 'mode=cloud' not in portzot_href and 'lang=he' in portzot_href, portzot_href
            page.locator('[data-lang=ar]').click()
            assert 'lang=ar' in page.locator('#program-nav a.program-card[data-program="biomimicry-elementary"]').get_attribute('href')
            page.locator('[data-lang=he]').click()
            page.locator('#program-nav a.program-card[data-program="biomimicry-elementary"]').click()
            expect(page.locator('#group-code')).to_be_visible()
            create = page.locator('.new-poster-link')
            expect(create).to_be_visible()
            assert 'view=create' in create.get_attribute('href') and 'from=hub' in create.get_attribute('href')
            create.click()
            expect(page.get_by_text('קוד מדריך', exact=True)).to_be_visible()
            page.goto(f'{BASE}/')
            expect(page.locator('#program-nav')).to_be_visible()
            workspace_rpc = '**/rest/v1/rpc/research_group_workspace'
            page.route(workspace_rpc, lambda route: route.fulfill(json={'available': False}))
            page.locator('#program-nav a.program-card[data-program="portzot-derech"]').click()
            expect(page.get_by_text('מרחב החקר של קורס זה טרם נפתח לכניסת תלמידים.')).to_be_visible()
            expect(page.locator('#group-code')).to_have_count(0)
            page.route(workspace_rpc, lambda route: route.fulfill(json={'available': True}))
            page.reload()
            expect(page.locator('#group-code')).to_be_visible()
            expect(page.locator('.new-poster-link')).to_have_count(0)
            page.unroute(workspace_rpc)
            page.goto(f'{BASE}/')
            expect(page.locator('#program-nav')).to_be_visible()

            registry = json.loads(get('/programs/registry.json')[1])
            for program in registry:
                if program == 'spacetech':
                    continue
                page.goto(f'{BASE}/{program}/')
                expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=20000)
                base_href = page.evaluate('() => document.querySelector("base")?.href')
                assert base_href.endswith(f'{PREFIX}/app/'), base_href
                if program == 'premium':
                    expect(page.locator('#border-color')).to_have_value('#b0c4d8')

            # Explicit Premium cloud links must not silently open local editors.
            page.route('**/app/cloud-runtime.json', lambda route: route.fulfill(json={'url': 'http://127.0.0.1:8091', 'dashboardBridge': 'http://127.0.0.1:8091/fixture-bridge', 'publishableKey': 'synthetic-public-key'}))
            for lang, label in [('he','יצירת פוסטר חדש'),('ar','إنشاء ملصق جديد')]:
                page.goto(f'{BASE}/premium/prompt/?mode=cloud&lang={lang}')
                expect(page.locator('#group-code')).to_be_visible()
                assert '/premium/hub/' in page.url and 'open=prompt' in page.url
                page.get_by_role('link', name=label).click()
                expect(page.locator('#poster-access input[pattern]')).to_have_attribute('maxlength', '4')
            page.unroute('**/app/cloud-runtime.json')

            for lang, label in [('he','למדריכים בלבד · יצירת פוסטר חדש'),('ar','للمرشدين فقط · إنشاء ملصق جديد')]:
                page.goto(f'{BASE}/spacetech/hub/?mode=cloud&open=poster&lang={lang}')
                expect(page.locator('#group-code')).to_be_visible()
                page.get_by_role('link', name=label).click()
                expect(page.locator('#poster-access input[pattern]')).to_have_attribute('maxlength', '4')
            page.goto(f'{BASE}/spacetech/')
            expect(page.locator('#poster-access button').first).to_be_visible()
            expect(page.locator('#border-color')).to_have_value('#58e7ff')

            page.goto(f'{BASE}/spacetech/research/?lang=ar')
            expect(page.locator('#poster-editor-language')).to_have_text('עברית')
            expect(page.locator('#poster-access input[pattern]')).to_be_visible()
            page.reload()
            expect(page.locator('#poster-access input[pattern]')).to_be_visible()

            page.goto(f'{BASE}/spacetech/prompt/')
            expect(page.locator('#panel')).to_be_visible()
            page.goto(f'{BASE}/spacetech/pitch/')
            expect(page.get_by_role('heading', name='פיץ׳ הקבוצה')).to_be_visible()
            expect(page.locator('input[id^=pitch-role-]')).to_have_count(4)

            if js_errors:
                failures.append('JS errors: ' + '; '.join(js_errors[:5]))
            app_404 = [url for url in missing if f'{PREFIX}/app/' in url]
            if app_404:
                failures.append('404s: ' + ', '.join(app_404[:8]))
            browser.close()

        # Production bridge configs must not keep loopback origins.
        for path in (
            REPO / 'central-bridge' / 'index.html',
        ):
            text = path.read_text(encoding='utf-8')
            if '127.0.0.1' in text or 'localhost' in text:
                failures.append(f'loopback origin in {path.name}')

        if failures:
            print('FAIL')
            for item in failures:
                print(item)
            return 1
        print('PASS Pages-like static smoke: routes, refresh, assets, publicEntry filter, no loopback')
        return 0
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()


if __name__ == '__main__':
    raise SystemExit(main())
