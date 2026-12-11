"""Isolated browser checks for the elementary group workspace and poster."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import re
import subprocess
from threading import Thread
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen

from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
REST = os.environ.get("BIOMIMICRY_TEST_REST", "http://127.0.0.1:18640")
assert urlsplit(REST).hostname == "127.0.0.1", "This test must use isolated PostgreSQL fixtures"


def png(color):
    stream = BytesIO()
    Image.new("RGB", (32, 32), color=color).save(stream, format="PNG")
    return stream.getvalue()


class Fixture(SimpleHTTPRequestHandler):
    images = {}

    def media_args(self, mode):
        params = {key: values[0] for key, values in parse_qs(urlsplit(self.path).query).items()}
        assert re.fullmatch(r"[a-f0-9]{64}", params["image"])
        assert re.fullmatch(r"[a-f0-9-]{36}", params["id"])
        endpoint = "biomimicry_project_media" if params.get("project") == "1" else "central_poster"
        payload = {"p_action": "media", "p": {
            "program": params["program"], "id": params["id"], "hash": params["image"],
            "session": self.headers["x-poster-session"], "mode": mode,
        }}
        request = Request(REST + "/rpc/" + endpoint, json.dumps(payload).encode(),
                          headers={"Content-Type": "application/json"})
        with urlopen(request, timeout=8) as response:
            allowed = json.load(response).get("allowed", False)
        return allowed, (params["id"], params["image"])

    def do_PUT(self):
        assert urlsplit(self.path).path == "/functions/v1/central-poster-media"
        allowed, key = self.media_args("write")
        if not allowed:
            self.send_error(403)
            return
        data = self.rfile.read(int(self.headers["Content-Length"]))
        assert key[1] == sha256(data).hexdigest()
        object_name = "/".join(key)
        # Only the local fixture is written. The authorization above is the actual PostgreSQL RPC.
        fixture_db = os.environ["BIOMIMICRY_TEST_FIXTURE_CONTAINER"]
        assert fixture_db.startswith("biomimicry-") and fixture_db.endswith("-db")
        subprocess.run(["docker", "exec", fixture_db, "psql", "-X", "-U", "postgres",
                        "-v", "ON_ERROR_STOP=1", "-c",
                        f"insert into storage.objects (bucket_id,name) select 'central-posters','{object_name}' "
                        f"where not exists (select from storage.objects where bucket_id='central-posters' and name='{object_name}')"],
                       check=True, capture_output=True)
        self.images[key] = (data, self.headers["Content-Type"])
        self.send_response(200)
        self.end_headers()

    def log_message(self, *_):
        pass

    def json_response(self, value):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(value).encode())

    def do_GET(self):
        if urlsplit(self.path).path == "/functions/v1/central-poster-media":
            allowed, key = self.media_args("read")
            if not allowed or key not in self.images:
                self.send_error(403)
                return
            data, mime = self.images[key]
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.end_headers()
            self.wfile.write(data)
        elif self.path == "/app/cloud-runtime.json":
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


def product_check(page, code="١٢٣٤٥٦"):
    page.goto(base + "/app/biomimicry-elementary/product/?lang=ar")
    expect(page.locator("#group-code")).to_be_visible()
    page.locator("#group-code").fill(code)
    page.locator("button[type=submit]").click()
    expect(page.get_by_role("heading", name="اللقاء ٨ · وُلد مخترع")).to_be_visible()
    expect(page.locator("html")).to_have_attribute("lang", "ar")
    expect(page.locator(".bio-summary").first).to_contain_text("الضفدع")
    expect(page.locator('.bio-parts textarea[name="idea"]').first).to_have_value("יציבות ברכב")
    expect(page.locator('textarea[name="ideaUpdate"]')).to_have_value("")
    expect(page.locator('textarea[name="ideaUpdate"]')).to_have_attribute("placeholder", "יציבות ברכב")
    expect(page.locator('input[type="file"]')).to_have_count(0)
    page.get_by_role("textbox", name="اسم المنتج", exact=True).fill("מוצר משופר")
    page.locator('#product-step-2 textarea[name="problem"]').fill("حل مشكلة حقيقية")
    page.get_by_text("نوع المشكلة (اختياري)", exact=True).click()
    page.locator('input[name="problemCategoryOption"][value="fall"]').check()
    if page.locator('.bio-parts [name="name"]').count() == 0:
        page.get_by_role("button", name="إضافة جزء", exact=False).click()
    page.locator('.bio-parts [name="name"]').first.fill("سطح")
    page.locator('.bio-parts [name="role"]').first.fill("للدعم")
    part = page.locator('.bio-product-part').first
    part.locator('select[name="materialChoice"]').select_option('__other')
    part.locator('input[name="material"]').fill("مطاط تجريبي")
    for key, values in {"audience": ["children", "adults"], "where": ["school", "home"],
                        "texture": ["rough", "flexible"], "howWorks": ["wear", "push"],
                        "natureLink": ["structure", "shape"]}.items():
        for value in values:
            page.locator(f'input[name="{key}Option"][value="{value}"]').check()
    for color in ['green', 'black']:
        page.locator(f'input[name="colorIds"][value="{color}"]').check()
    page.locator('.bio-parts input[type="checkbox"]').first.check()
    expect(page.locator(".module-shell-main [role=status]").first).to_have_text("حُفظ في السحابة")
    page.reload()
    expect(page.locator('#product-step-2 textarea[name="problem"]')).to_have_value("حل مشكلة حقيقية")
    expect(page.locator('.bio-parts [name="role"]').first).to_have_value("للدعم")
    expect(page.locator('.bio-product-part select[name="materialChoice"]').first).to_have_value('__other')
    expect(page.locator('.bio-product-part input[name="material"]').first).to_have_value("مطاط تجريبي")
    expect(page.locator('input[name="whereOption"][value="school"]')).to_be_checked()
    expect(page.locator('input[name="colorIds"][value="green"]')).to_be_checked()
    expect(page.locator('input[name="colorIds"][value="black"]')).to_be_checked()
    expect(page.locator('.bio-parts input[type="checkbox"]').first).to_be_checked()
    expect(page.locator('input[name="problemCategoryOption"][value="fall"]')).to_be_checked()
    page.get_by_text("ملخّص مواصفات المنتج").click()
    expect(page.locator(".bio-summary-groups")).to_contain_text("حل مشكلة حقيقية")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")


def poster_handoff_check(page):
    page.goto(base + "/app/biomimicry-elementary/?mode=cloud&lang=he")
    expect(page.locator("#poster-project")).to_have_value("קבוצת בדיקה", timeout=15000)
    page.locator('.sptab[data-tab="content"]').click()
    expect(page.locator("[data-project-excerpts], [data-project-review], #poster-visualization")).to_have_count(0)
    expect(page.locator("#panel-problem")).to_have_value("حل مشكلة حقيقية")
    page.locator("#panel-feedback").fill("משוב מהעמיתים")
    page.locator("#panel-improvement").fill("הוספנו ידית")
    assert page.evaluate("window.posterEditor.flush()")
    page.reload()
    expect(page.locator("#problem")).to_have_value("حل مشكلة حقيقية")
    page.locator('.sptab[data-tab="content"]').click()
    expect(page.locator("#panel-feedback")).to_have_value("משוב מהעמיתים")
    expect(page.locator("#panel-improvement")).to_have_value("הוספנו ידית")
    expect(page.locator("#elementary-legacy-answers")).to_contain_text("תשובה היסטורית")
    expect(page.locator("#poster .image-box")).to_have_count(3)
    expect(page.locator("#image-box-2 .exhibition-image-caption")).to_have_count(0)
    page.goto(base + "/app/biomimicry-elementary/?mode=cloud&lang=ar")
    page.locator('.sptab[data-tab="content"]').click()
    expect(page.locator("[data-project-excerpts], [data-project-review], #poster-visualization")).to_have_count(0)
    expect(page.locator("#poster-project")).to_have_value("קבוצת בדיקה")


def approved_sources_check(page):
    page.goto(base + "/app/biomimicry-elementary/prompt/?mode=cloud&lang=he")
    expect(page.get_by_role("heading", name="מרעיון להדמיה")).to_be_visible()
    expect(page.get_by_text("9. שם המוצר", exact=True)).not_to_be_visible()
    completion = page.get_by_role("heading", name="השלמות למידע מהחקר והאפיון").locator("..")
    for select in completion.locator("select").all():
        if not select.input_value():
            select.select_option(index=1)
    if completion.get_by_role("checkbox").count():
        completion.get_by_role("checkbox").first.check()
    for textarea in completion.locator("textarea:visible,input[type=text]:visible").all():
        if not textarea.input_value():
            textarea.fill("פתרון שימושי")
    page.get_by_role("button", name="צור פרומפט", exact=True).click()
    expect(page.locator("textarea[readonly]")).to_have_count(0)
    copy = page.get_by_role("button", name="העתקת הפרומפט המוכן")
    expect(copy).to_have_count(1)
    page.evaluate("""() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.__copiedPrompt = text; } } })""")
    copy.click()
    copied = page.evaluate("window.__copiedPrompt")
    for value in ["בית הספר", "ילדים", "ירוק", "שחור", "مطاط تجريبي", "לובשים", "במבנה", "1024:1024", "357:162", "THREE separate"]:
        assert value in copied, value
    expect(page.locator(".bio-copy-message")).to_contain_text("הפרומפט הועתק")
    for slot, color in zip(("overview", "organism", "inspiration"), ("red", "blue", "green")):
        page.locator(f'input[name="{slot}"]').set_input_files(
            {"name": slot + ".png", "mimeType": "image/png", "buffer": png(color)})
    expect(page.locator("img.bio-render-image")).to_have_count(3)
    page.get_by_text("שיפור ועידון התמונה").click()
    page.locator('textarea[name="changeText"]').fill("להגדיל את התקריב")
    page.get_by_role("button", name="צור פרומפט משופר (V2)").click()
    expect(page.locator('select[aria-label="גרסאות קודמות"] option')).to_have_count(2)
    copy.click()
    assert "להגדיל את התקריב" in page.evaluate("window.__copiedPrompt")
    expect(page.locator("textarea[readonly]")).to_have_count(0)
    saved = page.locator(".module-shell-main [role=status]").first
    expect(saved).to_have_text("נשמר בענן")

    replacement = png("purple")
    replacement_path = re.compile(r"/functions/v1/central-poster-media\?.*\bimage=" + sha256(replacement).hexdigest())
    pending = []

    def delay_replacement(route):
        if route.request.method == "PUT":
            pending.append(route)
        else:
            route.continue_()

    page.route(replacement_path, delay_replacement)
    finished_requests = []

    def record_completed(request):
        if request.method == "POST" and request.url.endswith("/rpc/biomimicry_project_module"):
            data = request.post_data_json
            if data.get("p_action") == "save" and data.get("p", {}).get("status") == "completed":
                finished_requests.append(request)

    page.on("request", record_completed)
    with page.expect_request(lambda request: request.method == "PUT" and replacement_path.search(request.url)):
        page.locator('input[name="overview"]').set_input_files(
            {"name": "replacement.png", "mimeType": "image/png", "buffer": replacement})
    page.get_by_role("button", name="סיום שלב ההדמיות").click()
    expect(saved).to_have_text("נשמר בענן")
    assert not finished_requests, "The module finished before the replacement was uploaded"
    assert len(pending) == 1
    pending.pop().continue_()
    page.unroute(replacement_path, delay_replacement)
    page.remove_listener("request", record_completed)
    expect(page.get_by_text("הדמיות קודמות", exact=True)).to_be_visible()
    expect(saved).to_have_text("נשמר בענן")
    page.reload()
    expect(page.locator('select[aria-label="גרסאות קודמות"] option')).to_have_count(2)
    expect(page.locator("img.bio-render-image")).to_have_count(3)
    page.get_by_text("הדמיות קודמות", exact=True).click()
    historical = page.get_by_role("button", name="בחירה בהדמיה זו")
    expect(historical).to_have_count(1)
    historical.click()
    expect(page.locator(".module-shell-main [role=status]").first).to_have_text("נשמר בענן")

    page.get_by_role("button", name="סיום שלב ההדמיות").click()
    page.get_by_role("button", name="מעבר לפוסטר חקר").click()
    page.wait_for_url("**/biomimicry-elementary/?mode=cloud")
    page.locator('.sptab[data-tab="content"]').click()
    for slot in ("main","1","2"):
        expect(page.locator("#img-" + slot)).to_have_class(re.compile("show"))
    expect(page.locator(".poster-image-question .has-image")).to_have_count(3)
    for slot in ("1","2"):
        assert page.locator("#img-" + slot).evaluate("(el) => getComputedStyle(el).objectFit") == "cover"
    for box in ("problem","need","feedback","improvement"):
        assert page.locator("#c-" + box + " textarea").evaluate("(el) => getComputedStyle(el).textAlign") == "center"
    page.set_viewport_size({"width": 1440, "height": 900})
    page.evaluate("window.dispatchEvent(new Event('resize'))")
    # The editor workspace scrolls vertically instead of shrinking the poster to the viewport
    # height, and the poster is never wider than its pane (no horizontal scrolling).
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.emulate_media(media="print")
    assert page.locator("#poster").evaluate("(el) => getComputedStyle(el).zoom") == "1"
    assert page.locator("#poster").evaluate("(el) => getComputedStyle(el).transform") == "none"
    page.emulate_media(media="screen")
    assert page.evaluate("window.posterEditor.flush()")
    expect(page.locator("#poster-project")).to_have_value("קבוצת בדיקה")

    page.goto(base + "/app/biomimicry-elementary/pitch/?mode=cloud&lang=he")
    expect(page.get_by_role("heading", name="מפגש 10 · פיץ׳ ופרזנטציה")).to_be_visible()
    expect(page.get_by_role("heading", name="אור")).to_be_visible()
    expect(page.get_by_role("heading", name="נור")).to_be_visible()
    original = page.locator(".module-card textarea")
    expect(original.first).to_have_value("שלום,")
    expect(original.last).to_have_value("תודה על ההקשבה.")
    original.first.fill("שלום לכיתה,")
    page.get_by_role("button", name="שמירה וסיום").click()
    expect(page.get_by_text("הנאום נשמר.")).to_be_visible()
    page.goto(base + "/app/biomimicry-elementary/pitch/?mode=cloud&lang=ar")
    expect(page.locator(".module-card textarea").first).to_have_value("مرحبًا،")
    page.goto(base + "/app/biomimicry-elementary/pitch/?mode=cloud&lang=he")
    expect(page.locator(".module-card textarea").first).to_have_value("שלום לכיתה,")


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
        if os.environ.get("BIOMIMICRY_TEST_FIXTURE_CONTAINER"):
            approved_sources_check(page)
            print("PASS approved prompt, three images and revision history, poster pick, bilingual speech and cloud restore")
        page.goto(base + "/app/biomimicry-elementary/product/?lang=ar")
        expect(page.get_by_role("heading", name="اللقاء ٨ · وُلد مخترع")).to_be_visible()
        page.evaluate("sessionStorage.removeItem('central_group_session_v1')")
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))")
        expect(page.locator("#module-shell")).not_to_be_visible()
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))")
        expect(page.locator("#group-code")).to_be_visible()
    print("PASS protected product module, existing group code, Arabic mobile, reused research, cloud restore, existing poster handoff and historical answer preservation")
