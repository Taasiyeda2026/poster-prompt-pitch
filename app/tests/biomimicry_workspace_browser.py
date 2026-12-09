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
            self.json_response({"url": base, "publishableKey": "synthetic-key", "dashboardBridge": base + "/central-bridge/index.html"})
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
    page.get_by_role("textbox", name="اسم المنتج", exact=True).fill("מוצר משופר")
    page.locator('textarea[name="problem"]').fill("حل مشكلة حقيقية")
    page.locator('select[name="problemCategoryOption"]').select_option("fall")
    if page.locator('.bio-parts [name="name"]').count() == 0:
        page.get_by_role("button", name="إضافة جزء").click()
    page.locator('.bio-parts [name="name"]').first.fill("سطح")
    page.locator('.bio-parts [name="role"]').first.fill("للدعم")
    expect(page.get_by_role("checkbox")).to_have_count(4)
    page.get_by_role("checkbox").first.check()
    expect(page.locator(".module-shell-main [role=status]").first).to_have_text("حُفظ في السحابة")
    page.reload()
    expect(page.locator('textarea[name="problem"]')).to_have_value("حل مشكلة حقيقية")
    expect(page.locator('.bio-parts [name="role"]').first).to_have_value("للدعم")
    expect(page.locator('select[name="problemCategoryOption"]')).to_have_value("fall")
    page.get_by_text("ملخّص مواصفات المنتج").click()
    expect(page.locator("details .bio-summary")).to_contain_text("حل مشكلة حقيقية")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")


def poster_handoff_check(page):
    page.goto(base + "/app/biomimicry-elementary/?mode=cloud&lang=he")
    expect(page.locator("#poster-project")).to_have_value("קבוצת בדיקה", timeout=15000)
    page.locator('.sptab[data-tab="content"]').click()
    project_card = page.locator("#panel-poster-project").locator("xpath=ancestor::div[contains(@class,'edit-card')][1]")
    expect(project_card.locator("[data-project-source]")).to_contain_text("מוצר משופר")
    expect(project_card.locator("[data-project-source] button")).to_have_count(0)
    problem_card = page.locator("#panel-problem").locator("xpath=ancestor::div[contains(@class,'edit-card')][1]")
    if not page.locator("#panel-problem").input_value():
        problem_card.locator("summary").click()
        problem_card.get_by_role("button", name="העברה לשדה הריק").click()
    else:
        expect(problem_card.locator("[data-project-source] button")).to_have_count(0)
    expect(page.locator("#panel-problem")).to_have_value("حل مشكلة حقيقية")
    page.evaluate("window.posterEditor.flush()")
    page.reload()
    expect(page.locator("#problem")).to_have_value("حل مشكلة حقيقية")
    expect(page.locator("#elementary-legacy-answers")).to_contain_text("תשובה היסטורית")
    expect(page.locator("#poster .image-box")).to_have_count(3)
    expect(page.locator("#poster-project")).to_have_value("קבוצת בדיקה")


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Fixture, directory=str(ROOT)))
    base = f"http://127.0.0.1:{server.server_port}"
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium"),
                                             args=["--no-sandbox"])
        page = browser.new_page(viewport={"width": 375, "height": 820}, service_workers="block")
        product_check(page)
        poster_handoff_check(page)
        page.goto(base + "/app/biomimicry-elementary/product/?lang=ar")
        expect(page.get_by_role("heading", name="اللقاء ٧ · تحديد المنتج")).to_be_visible()
        page.evaluate("sessionStorage.removeItem('central_group_session_v1')")
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))")
        expect(page.locator("#module-shell")).not_to_be_visible()
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))")
        expect(page.locator("#group-code")).to_be_visible()
    print("PASS protected product module, existing group code, Arabic mobile, reused research, cloud restore, existing poster handoff and historical answer preservation")
