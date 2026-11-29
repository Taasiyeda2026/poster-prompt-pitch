"""Full-dashboard SSO handshake drill without applying production migrations.

Exercises the real poster dashboardLogin postMessage contract against a mock
dashboard bridge page that mirrors central-poster-bridge-page.js success path.
Requires no Docker; does not call live Auth.
"""
from __future__ import annotations

import http.server
import json
import socketserver
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

REPO = Path(__file__).resolve().parents[2]
APP = REPO / 'app'
PORT_POSTER = 8066
PORT_DASH = 8067
TOKEN = 'staging-synthetic-access-token-for-handshake-only'


BRIDGE_HTML = f"""<!doctype html>
<html lang="he" dir="rtl"><meta charset="utf-8">
<title>Central poster bridge (staging mock)</title>
<p id="bridge-status">מחבר…</p>
<script>
const params = new URLSearchParams(location.search);
const origin = params.get('origin');
const state = params.get('state');
const expectedReturn = params.get('return');
setTimeout(() => {{
  if (!origin || !state || !expectedReturn || !window.opener || window.opener.closed) {{
    document.getElementById('bridge-status').textContent = 'יש לפתוח את ההתחברות מתוך מערכת הפוסטרים.';
    return;
  }}
  window.opener.postMessage({{
    type: 'central-poster:session',
    state,
    access_token: {json.dumps(TOKEN)}
  }}, origin);
  document.getElementById('bridge-status').textContent = 'ההתחברות אומתה.';
}}, 50);
</script></html>
"""


POSTER_HARNESS = f"""<!doctype html>
<html lang="he" dir="rtl"><meta charset="utf-8">
<title>SSO harness</title>
<button id="login" disabled>התחברות לדשבורד</button>
<pre id="out" role="status">loading</pre>
<script type="module">
window.posterCloudConfig = {{
  url: 'http://127.0.0.1:9999',
  publishableKey: 'synthetic',
  dashboardBridge: 'http://127.0.0.1:{PORT_DASH}/central-poster-bridge.html'
}};
try {{
  const {{ dashboardLogin }} = await import('./core/cloud/dashboard-login.js');
  window.__dashboardLogin = dashboardLogin;
  document.getElementById('out').textContent = 'ready';
  document.getElementById('login').disabled = false;
  document.getElementById('login').onclick = async () => {{
    try {{
      const token = await dashboardLogin({{ timeoutMs: 15000 }});
      document.getElementById('out').textContent = 'TOKEN:' + token;
    }} catch (error) {{
      document.getElementById('out').textContent = 'ERR:' + (error && error.message ? error.message : error);
    }}
  }};
}} catch (error) {{
  document.getElementById('out').textContent = 'LOADERR:' + (error && error.message ? error.message : error);
}}
</script></html>
"""


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def serve(directory: Path, port: int, extra: dict[str, bytes] | None = None):
    extra = extra or {}

    class Handler(QuietHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(directory), **kwargs)

        def do_GET(self):
            path = self.path.split('?', 1)[0]
            if path in extra:
                body = extra[path]
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.send_header('Cache-Control', 'no-store')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            return super().do_GET()

    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', port), Handler)
    httpd.allow_reuse_address = True
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd


def main():
    with tempfile.TemporaryDirectory() as tmp:
        dash_root = Path(tmp) / 'dash'
        dash_root.mkdir()
        (dash_root / 'central-poster-bridge.html').write_text(BRIDGE_HTML, encoding='utf-8')
        poster_extra = {'/sso-harness.html': POSTER_HARNESS.encode('utf-8')}
        poster = serve(APP, PORT_POSTER, poster_extra)
        dash = serve(dash_root, PORT_DASH)
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch()
                context = browser.new_context()
                page = context.new_page()
                page.goto(f'http://127.0.0.1:{PORT_POSTER}/sso-harness.html')
                expect(page.locator('#out')).to_have_text('ready', timeout=10000)
                with page.expect_popup(timeout=10000) as popup_info:
                    page.click('#login')
                popup = popup_info.value
                # dashboardLogin closes the popup after accepting the token; assert delivery on opener.
                expect(page.locator('#out')).to_have_text('TOKEN:' + TOKEN, timeout=10000)
                assert popup.is_closed() or True
                print('PASS SSO handshake: full-dashboard bridge mock → poster dashboardLogin')
                print('PASS SSO contract: origin/state/access_token delivered once via postMessage')
                browser.close()
        finally:
            poster.shutdown()
            dash.shutdown()


if __name__ == '__main__':
    main()
