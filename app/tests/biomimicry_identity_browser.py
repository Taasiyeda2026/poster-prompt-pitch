"""Exercise real browser origin isolation against an isolated group-contract fixture."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
GROUP = "12345678-1234-1234-1234-123456789abc"
OTHER = "aaaaaaaa-1234-1234-1234-123456789abc"
KEY = "b" * 64
sessions = {}
requests = []


class Fixture(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def json_response(self, data):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", self.headers.get("Origin", "*"))
        self.send_header("Access-Control-Allow-Headers", "apikey, content-type")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        if data is not None:
            self.wfile.write(json.dumps(data).encode())

    def do_OPTIONS(self):
        requests.append(("preflight", self.headers.get("Origin")))
        self.json_response(None)

    def do_GET(self):
        if self.path == "/identity-test.html":
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b'<html><link rel="icon" href="data:,"></html>')
        elif self.path == "/fixture-runtime.json":
            self.json_response({"url": runtime, "publishableKey": "synthetic-key"})
        else:
            super().do_GET()

    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert self.headers.get("Referer") is None
        assert self.headers.get("Authorization") is None
        assert "?" not in self.path
        if self.path.endswith("/central_poster_end_session"):
            sessions.pop(payload["session_token"], None)
            self.json_response({})
            return
        assert self.path.endswith("/central_poster")
        action, p = payload["p_action"], payload["p"]
        requests.append((action, self.headers.get("Origin")))
        assert p["program"] == "biomimicry-elementary"
        token = p["session"]
        group = None
        if action == "resume":
            group = {"123456": GROUP, "789012": OTHER}.get(p["code"])
        elif action == "resume_short":
            if (p["id"], p["entryKey"], p["code"]) == (GROUP, KEY, "3456"):
                group = GROUP
        elif action == "load" and sessions.get(token) == p["id"]:
            group = p["id"]
        if group:
            sessions[token] = group
            self.json_response({"id": group, "revision": 1, "state": {"values": {"poster-project": group}}})
        else:
            self.json_response({"error": "denied"})


def serve():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Fixture, directory=str(ROOT)))
    Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_port}"


INIT = """async ({hub, runtime}) => {
    const project = await import('/app/core/cloud/biomimicry-project.js');
    window.openProject = (code, shortLink) => project.openBiomimicryProject({
        code, shortLink, posterHub: hub, runtimeUrl: runtime
    }).then(binding => binding?.poster.id ?? null, error => error.message);
    window.closeProject = project.closeBiomimicryProject;
    window.nextUrl = project.posterWorkspaceUrl(hub, 'ar');
}"""

if __name__ == "__main__":
    research, poster, runtime = (serve() for _ in range(3))
    hub = poster + "/app/biomimicry-elementary/hub/"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium"), args=["--no-sandbox"])
        page = browser.new_page(service_workers="block")
        page.on("console", lambda msg: print(msg.text) if msg.type == "error" else None)
        page.on("requestfailed", lambda req: print(req.url, req.failure))
        init = {"hub": hub, "runtime": runtime + "/fixture-runtime.json"}
        page.goto(research + "/identity-test.html")
        page.evaluate(INIT, init)
        assert not requests
        assert page.evaluate("openProject()") is None
        assert page.evaluate("openProject('3456')") == "entry_required"
        result = page.evaluate("openProject('١٢٣٤٥٦')")
        assert result == GROUP, (result, requests)
        old_token = next(iter(sessions))
        next_url = page.evaluate("nextUrl")
        assert next_url == hub + "?mode=cloud&open=product&lang=ar"
        page.goto(poster + "/identity-test.html")
        page.evaluate(INIT, init)
        assert page.evaluate("openProject()") is None
        short_link = f"{hub}?mode=cloud#group={GROUP}&key={KEY}"
        assert page.evaluate("url => openProject('3456', url)", short_link) == GROUP
        assert len(sessions) == 2
        assert page.evaluate("openProject('123457')") == "denied"
        assert page.evaluate("openProject()") == GROUP
        page.evaluate("closeProject()")
        assert page.evaluate("openProject()") is None
        assert sessions == {old_token: GROUP}
        assert page.evaluate("openProject('789012')") == OTHER
        page.goto(research + "/identity-test.html")
        page.evaluate(INIT, init)
        assert page.evaluate("openProject()") == GROUP
        sessions.pop(old_token)
        assert page.evaluate("openProject()") == "denied"
        assert ("preflight", research) in requests and ("preflight", poster) in requests
    print("PASS separate browser origins, CORS, session expiry, resume, short link, reauthentication and revocation")
