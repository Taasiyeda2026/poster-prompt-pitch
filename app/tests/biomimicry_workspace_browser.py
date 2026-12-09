"""Isolated browser checks for the elementary group workspace and poster."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from threading import Thread
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
REST = os.environ.get("BIOMIMICRY_TEST_REST", "http://127.0.0.1:18640")
assert urlsplit(REST).hostname == "127.0.0.1", "This test must use isolated PostgreSQL fixtures"


class Fixture(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def json_response(self, value):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(value).encode())

    def do_GET(self):
        if self.path == "/app/cloud-runtime.json":
            self.json_response({"url": base, "publishableKey": "synthetic-key"})
        elif self.path == "/app/programs/biomimicry-elementary.json":
            profile = json.loads((ROOT / self.path[1:]).read_bytes())
            profile["projectWorkspace"]["enabled"] = True
            self.json_response(profile)
        else:
            super().do_GET()

    def do_POST(self):
        assert self.path.startswith("/rest/v1/rpc/")
        req = Request(REST + self.path.removeprefix("/rest/v1"),
                      data=self.rfile.read(int(self.headers["Content-Length"])),
                      headers={"Content-Type": "application/json"})
        try:
            response = urlopen(req, timeout=8)
        except HTTPError as error:
            response = error
        self.send_response(response.status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(response.read())


def product_check(page):
    page.goto(base + "/app/biomimicry-elementary/product/?lang=ar")
    expect(page.locator("#group-code")).to_be_visible()
    page.locator("#group-code").fill("١٢٣٤٥٦")
    page.locator("button[type=submit]").click()
    expect(page.get_by_role("heading", name="اللقاء ٧ · تحديد المنتج")).to_be_visible()
    expect(page.locator("html")).to_have_attribute("lang", "ar")
    expect(page.locator(".bio-summary").first).to_contain_text("الضفدع")
    expect(page.locator('textarea[name="ideaUpdate"]')).to_have_value("")
    expect(page.locator('textarea[name="ideaUpdate"]')).to_have_attribute("placeholder", "יציבות ברכב")
    expect(page.locator('input[type="file"]')).to_have_count(0)
    page.locator('input[name="name"]').fill("מוצר משופר")
    page.locator('textarea[name="problem"]').fill("حل مشكلة حقيقية")
    page.get_by_role("button", name="إضافة جزء").click()
    page.locator('.bio-part [name="name"]').fill("سطح")
    page.locator('.bio-part [name="role"]').fill("للدعم")
    expect(page.get_by_role("checkbox")).to_have_count(4)
    page.get_by_role("checkbox").first.check()
    expect(page.locator(".module-shell-main [role=status]").first).to_have_text("حُفظ في السحابة")
    page.reload()
    expect(page.locator('textarea[name="problem"]')).to_have_value("حل مشكلة حقيقية")
    expect(page.locator('.bio-part [name="role"]')).to_have_value("للدعم")
    page.locator("summary").click()
    expect(page.locator("details .bio-summary")).to_contain_text("حل مشكلة حقيقية")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Fixture, directory=str(ROOT)))
    base = f"http://127.0.0.1:{server.server_port}"
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium"),
                                             args=["--no-sandbox"])
        page = browser.new_page(viewport={"width": 375, "height": 820}, service_workers="block")
        product_check(page)
    print("PASS protected product module, existing group code, Arabic mobile, reused research, and cloud restore")
