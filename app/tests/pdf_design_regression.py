"""Design/PDF regression for SpaceTech + Premium approved fixed-canvas layouts."""
from __future__ import annotations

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
LOG = EVIDENCE / 'pdf-design-regression.log'
OUT = EVIDENCE / 'pdf-design'


def log(line: str) -> None:
    stamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    text = f'{stamp} {line}'
    print(text)
    with LOG.open('a', encoding='utf-8') as handle:
        handle.write(text + '\n')


def ensure_server(port: int):
    import urllib.request
    base = f'http://127.0.0.1:{port}/app/'
    try:
        urllib.request.urlopen(base, timeout=1)
        return None
    except Exception:
        return subprocess.Popen(
            [sys.executable, str(REPO / 'app' / 'serve.py'), '--port', str(port)],
            cwd=str(REPO),
        )


def fill_basic(page):
    page.locator('#poster-project').fill('בדיקת רגרסיה')
    # short-desc is a hidden mirror field driven by the fill panel.
    page.locator('#short-desc').evaluate(
        '(el, value) => { el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); }',
        'תיאור קצר לבדיקת פריסה מאושרת',
    )
    page.locator('#poster-class').fill('ט1')
    page.locator('#poster-school').fill('בית ספר לבדיקה')


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8062)
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    proc = ensure_server(args.port)
    if proc:
        time.sleep(0.8)
    base = f'http://127.0.0.1:{args.port}/app'
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            page = browser.new_page(viewport={'width': 1400, 'height': 1100})
            for program in ('spacetech', 'premium'):
                page.goto(f'{base}/{program}/')
                expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=20000)
                fill_basic(page)
                poster = page.locator('#poster')
                expect(poster).to_be_visible()
                box = poster.bounding_box()
                assert box and box['width'] > 500 and abs(box['width'] / box['height'] - 794 / 1123) < .01, box  # scaled on-screen preview keeps the A4 ratio
                shot = OUT / f'{program}-editor.png'
                poster.screenshot(path=str(shot))
                pdf_path = OUT / f'{program}.pdf'
                page.pdf(path=str(pdf_path), prefer_css_page_size=True, print_background=True)
                assert pdf_path.stat().st_size > 10_000
                log(f'PASS {program} editor screenshot + PDF ({pdf_path.stat().st_size} bytes)')
            # Arabic layout smoke for SpaceTech
            page.goto(f'{base}/spacetech/?lang=ar')
            expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=20000)
            expect(page.locator('html')).to_have_attribute('lang', 'ar')
            page.locator('#poster').screenshot(path=str(OUT / 'spacetech-ar-editor.png'))
            log('PASS spacetech arabic editor screenshot')
            browser.close()
    finally:
        if proc:
            proc.terminate()
    log('DONE pdf/design regression')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
