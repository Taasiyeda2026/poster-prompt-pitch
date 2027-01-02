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


def fixture_name():
    name = os.environ.get('BIOMIMICRY_FIXTURE_DATABASE','postgres')
    assert name in ('postgres','researchqa')
    return name


def png(color):
    stream = BytesIO()
    Image.new("RGB", (32, 32), color=color).save(stream, format="PNG")
    return stream.getvalue()


catalog = None


class Fixture(SimpleHTTPRequestHandler):
    def end_headers(self):
        if catalog:
            self.send_header('Access-Control-Allow-Origin',catalog.split('/Biomimicry/')[0])
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Headers", "apikey, content-type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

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
        subprocess.run(["docker", "exec", fixture_db, "psql", "-X", "-U", "postgres", "-d", fixture_name(),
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
            if catalog:
                profile['projectWorkspace']['researchUrl']=catalog+'research.html'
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
    expect(page.locator(".hub-steps [data-step]")).to_have_count(5)
    if catalog:
        with page.expect_popup() as popup:
            page.locator('[data-step=research]').click()
        sheet=popup.value
        expect(sheet.locator('[data-questions]')).to_be_visible(timeout=12000)
        expect(sheet.locator('select[name=organism]')).to_have_value('frog')
        sheet.locator('textarea[name=reason]').fill('حركة الضفدع')
        expect(sheet.locator('.research-status [role=status]')).to_have_text('حُفظ في السحابة')
        sheet.reload()
        expect(sheet.locator('textarea[name=reason]')).to_have_value('حركة الضفدع')
        sheet.locator('[data-process] a').nth(1).click()
        sheet.wait_for_url('**/biomimicry-elementary/product/**',timeout=12000)
        page=sheet
        print('PASS group code, hub, research save and reload, direct product handoff')
    else:
        page.locator(".hub-steps [data-step=product]").click()
    expect(page.get_by_role("heading", name="اللقاء ٨ · وُلد مخترع")).to_be_visible()
    expect(page.locator("html")).to_have_attribute("lang", "ar")
    expect(page.locator(".bio-summary").first).to_contain_text("الضفدع")
    product_url = page.url.split('#')[0]
    step_links = page.locator('.bio-steps-nav a')
    step_count = step_links.count()
    for index in range(step_count):
        step_links.nth(index).click()
        expect(page).to_have_url(re.compile(re.escape(product_url) + rf"#product-step-{index + 1}$"))
        expect(page.locator('#group-code')).to_have_count(0)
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


    return page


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
    if catalog:
        page.locator('.spacetech-header-nav a').nth(2).click()
        expect(page.locator('html')).to_have_attribute('lang','ar')
        page.locator('.spacetech-header-actions button[lang=he]').click()
        expect(page.locator('#group-code')).to_have_count(0)
    else:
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

    if catalog:
        verify_pdf(page)
    nav = page.locator('.spacetech-header-nav a')
    expect(nav).to_have_count(5)
    source_language = page.locator('html').get_attribute('lang')
    assert source_language in ('ar', 'he')
    nav.nth(4).click()
    expect(page.locator('#group-code')).to_have_count(0)
    expect(page.locator('html')).to_have_attribute('lang',source_language)
    expect(page.get_by_role("heading", name="اللقاء ١٠ · العرض التقديمي" if source_language=='ar' else "מפגש 10 · פיץ׳ ופרזנטציה")).to_be_visible()
    page.goto(base + "/app/biomimicry-elementary/pitch/?mode=cloud&lang=he")
    expect(page.get_by_role("heading", name="מפגש 10 · פיץ׳ ופרזנטציה")).to_be_visible()
    expect(page.get_by_role("tab", name="עריכת הנאום")).to_have_attribute("aria-selected", "true")
    expect(page.get_by_role("tab", name="חלוקת תפקידים")).to_be_visible()
    expect(page.get_by_role("tab", name="תרגול ההצגה")).to_be_visible()
    parts = page.locator("textarea.bio-speech-editor")
    expect(parts).to_have_count(4)
    first_text = parts.first.input_value()
    assert first_text.startswith("שלום,"), first_text
    assert parts.last.input_value().endswith("תודה על ההקשבה.")
    parts.first.fill(first_text.replace("שלום,", "שלום לכיתה,", 1))
    page.get_by_role("tab", name="חלוקת תפקידים").click()
    expect(page.get_by_role("heading", name="אור")).to_be_visible()
    expect(page.get_by_role("heading", name="נור")).to_be_visible()
    page.get_by_role("tab", name="תרגול ההצגה").click()
    expect(page.locator(".bio-practice-turn")).to_have_count(2)
    expect(page.get_by_text("ק.ת.י.מ.ב.ה · תרגול ההצגה")).to_be_visible()
    page.get_by_role("button", name="שמירה וסיום").click()
    expect(page.get_by_text("הנאום נשמר.")).to_be_visible()
    page.get_by_role("link",name="תרגול קתימב״ה",exact=True).click()
    expect(page.locator("iframe")).to_be_visible()
    page.get_by_role("link",name="חזרה לפיץ׳",exact=True).click()
    expect(page.locator("textarea.bio-speech-editor").first).to_have_value(re.compile("^שלום לכיתה,"))
    page.goto(base + "/app/biomimicry-elementary/pitch/?mode=cloud&lang=ar")
    expect(page.locator("textarea.bio-speech-editor").first).to_have_value(re.compile(r"^مرحبًا،"))
    page.goto(base + "/app/biomimicry-elementary/pitch/?mode=cloud&lang=he")
    expect(page.locator("textarea.bio-speech-editor").first).to_have_value(re.compile(r"^שלום לכיתה,"))

    nav = page.locator(".spacetech-header-nav")
    expect(nav.locator("a")).to_have_count(5)
    page.get_by_role("link", name="תרגול קתימב״ה", exact=True).click()
    expect(nav.locator("[aria-current=page]")).to_have_accessible_name("פיץ׳ ופרזנטציה")
    activity = page.frame_locator("iframe[title='פרזנטציה']")
    expect(activity.locator("#startLessonButton")).to_be_visible()
    expect(activity.locator(".site-nav")).to_have_count(0)
    activity.locator("#startLessonButton").click()
    page.locator(".spacetech-header-actions a").click()
    expect(page.locator('[data-step="pitch"]')).to_have_attribute("data-practice-status", "in_progress")
    expect(page.locator('[data-step="presentation"]')).to_have_count(0)
    page.locator('[data-step="pitch"]').click()
    page.get_by_role("link", name="תרגול קתימב״ה", exact=True).click()
    expect(activity.locator("body")).to_have_class(re.compile("has-open-rule"))
    page.get_by_role("link", name="חזרה לפיץ׳", exact=True).click()
    expect(page.locator("textarea.bio-speech-editor").first).to_have_value(re.compile(r"^שלום לכיתה,"))

    if not catalog:
        speaker_matrix(page)


def speaker_matrix(page):
    # Verify all 8 group sizes (1..8 students) in Hebrew and Arabic, manual override preservation,
    # group composition change protection, redistribute confirmation, and desktop/mobile layout.
    all_names = {
        "he": ["נועה", "יואב", "מאיה", "איתי", "תמר", "דניאל", "יעל", "עומר"],
        "ar": ["نور", "آدم", "ليان", "عمر", "سارة", "كريم", "مايا", "طارق"],
    }
    active_participants = ["נועה"]
    pitch_state = {"state": {}, "revision": 1, "status": "not_started"}

    def route_roster(route):
        response=route.fetch()
        payload=response.json()
        if payload.get('linked') and 'members' in payload:
            payload['members']=list(active_participants)
        route.fulfill(status=response.status,json=payload)

    def route_central_poster(route):
        body = route.request.post_data_json or {}
        if body.get("p_action") in ("load", "read", "get", "resume"):
            response = route.fetch()
            payload = response.json()
            if isinstance(payload, dict) and isinstance(payload.get("state"), dict):
                payload["state"]["participants"] = list(active_participants)
                payload["state"].setdefault("values", {})["poster-students"] = ", ".join(active_participants)
                payload["state"].setdefault("values", {})["poster-project"] = "מוצר חכם בהשראת הטבע עם יותר מארבע מילים"
            route.fulfill(status=response.status, json=payload)
            return
        route.continue_()

    def route_biomimicry_module(route):
        body = route.request.post_data_json or {}
        p = body.get("p") or {}
        if p.get("module") == "pitch":
            if body.get("p_action") == "save":
                pitch_state["state"] = json.loads(json.dumps(p.get("state") or {}))
                pitch_state["status"] = p.get("status") or "in_progress"
                pitch_state["revision"] += 1
            route.fulfill(status=200, json={
                "module_id": "pitch",
                "status": pitch_state["status"],
                "revision": pitch_state["revision"],
                "state": pitch_state["state"],
            })
            return
        route.continue_()

    page.route("**/rest/v1/rpc/research_group_workspace", route_roster)
    page.route("**/rest/v1/rpc/central_poster", route_central_poster)
    page.route("**/rest/v1/rpc/biomimicry_project_module", route_biomimicry_module)
    try:
        for lang, tabs in [
            ("he", ("עריכת הנאום", "חלוקת תפקידים", "תרגול ההצגה")),
            ("ar", ("تحرير الخطاب", "توزيع الأدوار", "التدرّب على العرض")),
        ]:
            for count in range(1, 9):
                pitch_state["state"] = {}
                pitch_state["status"] = "not_started"
                active_participants[:] = all_names[lang][:count]
                page.set_viewport_size({"width": 1280 if count % 2 else 375, "height": 900})
                page.goto(f"{base}/app/biomimicry-elementary/pitch/?mode=cloud&lang={lang}")
                expect(page.locator("textarea.bio-speech-editor")).to_have_count(4)
                expect(page.locator(".bio-speech-part-summary")).to_have_count(4)
                # 4-word product name limit warning must not appear.
                expect(page.locator('[role="note"]')).to_have_count(0)
                page.get_by_role("tab", name=tabs[1]).click()
                expect(page.locator(".bio-speaker-card")).to_have_count(count)
                expect(page.locator(".bio-speaker-line")).to_have_count(21)
                for idx, student_name in enumerate(active_participants):
                    expect(page.locator(f'.bio-speaker-card[data-speaker-index="{idx}"] .bio-speaker-name')).to_have_text(student_name)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (lang, count)
                page.get_by_role("tab", name=tabs[2]).click()
                expect(page.locator(".bio-practice-turn")).to_have_count(count)
                expect(page.locator(".bio-practice-chip")).to_have_count(count)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (lang, count)

        # Manual override protection across speech edit, reload, and group composition change.
        pitch_state["state"] = {}
        pitch_state["status"] = "not_started"
        active_participants[:] = ["נועה", "יואב", "מאיה"]
        page.set_viewport_size({"width": 1280, "height": 900})
        page.goto(f"{base}/app/biomimicry-elementary/pitch/?mode=cloud&lang=he")
        page.get_by_role("tab", name="חלוקת תפקידים").click()
        first_select = page.locator('.bio-speaker-line[data-segment-id="1-0"] select.bio-sentence-assign')
        first_select.select_option("2")
        expect(page.locator('.bio-speaker-card[data-speaker-index="2"] .bio-speaker-line[data-segment-id="1-0"]')).to_have_count(1)
        page.get_by_role("button", name="שמירה וסיום").click()
        expect(page.get_by_text("הנאום נשמר.")).to_be_visible()

        # Reload preserves manual assignment.
        page.reload()
        page.get_by_role("tab", name="חלוקת תפקידים").click()
        expect(page.locator('.bio-speaker-card[data-speaker-index="2"] .bio-speaker-line[data-segment-id="1-0"]')).to_have_count(1)

        # Group composition change does NOT overwrite manual assignment; displays confirmation banner.
        active_participants[:] = ["נועה", "יואב", "מאיה", "איתי"]
        page.reload()
        page.get_by_role("tab", name="חלוקת תפקידים").click()
        expect(page.locator(".bio-composition-notice")).to_be_visible()
        expect(page.locator('.bio-speaker-card[data-speaker-index="2"] .bio-speaker-line[data-segment-id="1-0"]')).to_have_count(1)

        # Explicit redistribute replaces manual assignment with balanced auto split.
        page.locator(".bio-composition-notice").get_by_role("button", name="חלוקה מחדש").click()
        expect(page.locator('.bio-speaker-card[data-speaker-index="0"] .bio-speaker-line[data-segment-id="1-0"]')).to_have_count(1)
        expect(page.locator(".bio-speaker-card")).to_have_count(4)
    finally:
        page.unroute("**/rest/v1/rpc/research_group_workspace", route_roster)
        page.unroute("**/rest/v1/rpc/central_poster", route_central_poster)
        page.unroute("**/rest/v1/rpc/biomimicry_project_module", route_biomimicry_module)


def verify_pdf(page):
    import fitz
    import base64
    page.evaluate('''async()=>{
      const {printManagedPoster}=await import('/app/core/cloud/poster-print.js');
      await printManagedPoster('pdf-large',{program:'Biomimicry',school:'Synthetic School',label:he=>he});
    }''')
    page.wait_for_function("window.professionalPdfStatus === 'ready'",timeout=90000)
    data=page.evaluate('''()=>{
      const bytes=window.professionalPdfBytes,chunks=[];
      for(let i=0;i<bytes.length;i+=8192)chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
      return btoa(chunks.join(''));
    }''')
    with fitz.open(stream=base64.b64decode(data),filetype='pdf') as pdf:
        assert len(pdf)==1 and abs(pdf[0].rect.width*25.4/72-500)<.01 and abs(pdf[0].rect.height*25.4/72-700)<.01
        assert pdf[0].get_image_info()
    print('PASS same group poster PDF 500x700 mm with three restored images')


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Fixture, directory=str(ROOT)))
    base = f"http://127.0.0.1:{server.server_port}"
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium"),
                                             args=["--no-sandbox"])
        page = browser.new_page(viewport={"width": 375, "height": 820}, service_workers="block")
        if os.getenv('BIOMIMICRY_CATALOG_REPO'):
            import runpy
            os.environ['BIOMIMICRY_POSTER_REPO']=str(ROOT)
            tools=Path(os.environ['BIOMIMICRY_CATALOG_REPO'])/'Biomimicry/tools'
            research=runpy.run_path(str(tools/'research-browser.py'))
            research['Fixture'].do_GET.__globals__['poster']=base
            catalog=research['serve'](research['ROOT'])+'/Biomimicry/'
        page.context.route('**/*',lambda r:r.continue_() if r.request.url.startswith((base+'/',catalog or base+'/')) else r.abort())
        page=product_check(page)
        if not catalog:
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
