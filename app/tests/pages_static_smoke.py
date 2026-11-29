"""Smoke the engine under a GitHub Pages-like /{repo}/app/ static prefix."""
from __future__ import annotations

import json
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
        if 'taasiyeda-poster-pilot-static-v11' not in sw:
            failures.append('SW cache not v11')
        if "'/app/core/editor.js'" in sw or '"/app/core/editor.js"' in sw:
            failures.append('SW still hardcodes /app/ asset paths')

        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            page = browser.new_page()
            js_errors = []
            page.on('pageerror', lambda exc: js_errors.append(str(exc)))
            missing = []
            page.on('response', lambda res: missing.append(res.url) if res.status == 404 else None)

            page.goto(f'{BASE}/')
            expect(page.locator('#program-nav')).to_be_visible(timeout=15000)
            # Incomplete programs must not expose deep links.
            assert page.locator('a.deep-link[href*="biomimicry"]').count() == 0
            assert page.locator('a.deep-link[href*="portzot"]').count() == 0

            for program in ('spacetech', 'premium'):
                page.goto(f'{BASE}/{program}/')
                expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=20000)
                base_href = page.evaluate('() => document.querySelector("base")?.href')
                assert base_href.endswith(f'{PREFIX}/app/'), base_href
                border = page.evaluate("() => document.getElementById('border-color')?.value")
                expected = '#58e7ff' if program == 'spacetech' else '#b0c4d8'
                assert border == expected, (program, border)

            page.goto(f'{BASE}/spacetech/research/')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=20000)
            page.reload()
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=20000)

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
