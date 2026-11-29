"""Module runtime acceptance — requires loopback server and Playwright."""
import argparse
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

REPO = Path(__file__).resolve().parents[2]
EVIDENCE = REPO / 'docs' / 'integration' / 'evidence' / 'phase-4'
EVIDENCE.mkdir(parents=True, exist_ok=True)
LOG = EVIDENCE / 'modules-acceptance.log'


def log(line):
    stamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    text = f'{stamp} {line}'
    print(text)
    with LOG.open('a', encoding='utf-8') as handle:
        handle.write(text + '\n')


def ensure_server(base, port):
    import urllib.request
    try:
        urllib.request.urlopen(base, timeout=1)
        return None
    except Exception:
        return subprocess.Popen(
            [sys.executable, str(REPO / 'app' / 'serve.py'), '--port', str(port)],
            cwd=str(REPO),
        )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8058)
    args = parser.parse_args()
    base = f'http://127.0.0.1:{args.port}/app'
    proc = ensure_server(base + '/', args.port)
    if proc:
        time.sleep(0.8)

    lines = []
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            page = browser.new_page()

            page.goto(f'{base}/')
            expect(page.locator('#program-nav')).to_be_visible(timeout=15000)
            expect(page.locator('.program-card')).to_have_count(8)
            lines.append('PASS picker lists eight programs')

            page.goto(f'{base}/spacetech/')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=15000)
            expect(page.locator('.poster-module-links a')).to_have_count(3)
            lines.append('PASS spacetech poster shows three module links')

            page.goto(f'{base}/premium/')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=15000)
            expect(page.locator('.poster-module-links a')).to_have_count(4)
            lines.append('PASS premium poster shows four module links')

            page.goto(f'{base}/spacetech/research/')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=15000)
            expect(page.locator('.module-research-form')).to_be_visible()
            first = page.locator('.module-research-form textarea').first
            first.fill('בדיקת מודול חקר')
            page.get_by_role('button', name='שמירה מקומית').click()
            expect(page.get_by_role('status')).to_contain_text('נשמר')
            lines.append('PASS spacetech research mount + local save')

            page.goto(f'{base}/spacetech/prompt/')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=15000)
            expect(page.locator('.module-prompt-output').first).to_be_visible()
            lines.append('PASS spacetech prompt opens')

            page.goto(f'{base}/spacetech/presentation/')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=15000)
            texts = page.locator('.module-shell-nav a').all_text_contents()
            assert 'פוסטר' in texts and 'חקר' in texts and 'פרומפט תמונה' in texts
            assert 'פרזנטציה' in texts
            assert 'פיץ׳' not in texts
            lines.append('PASS spacetech presentation opens and hides pitch')

            page.goto(f'{base}/premium/pitch/')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=15000)
            lines.append('PASS premium pitch opens')

            page.goto(f'{base}/rokhim-olam/hub/')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=15000)
            hub_texts = page.locator('.module-card-grid a, .module-shell-nav a').all_text_contents()
            assert any('פוסטר' in t or 'פיץ׳' in t or 'פרזנטציה' in t for t in hub_texts)
            lines.append('PASS rokhim-olam hub opens')

            page.goto(f'{base}/biomimicry-elementary/')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=15000)
            lines.append('PASS awaiting-content program opens hub')

            page.goto(f'{base}/spacetech/pitch/')
            expect(page.get_by_text('המודול אינו מופעל')).to_be_visible(timeout=8000)
            lines.append('PASS disabled spacetech pitch shows gate message')

            browser.close()
    finally:
        if proc:
            proc.terminate()

    for line in lines:
        log(line)
    log(f'DONE {len(lines)} checks')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
