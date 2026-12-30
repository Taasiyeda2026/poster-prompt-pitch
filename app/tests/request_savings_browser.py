"""Counts database requests from the real pages against synthetic backends."""
import copy
import os
import re
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("SPACETECH_CENTRAL_URL", "http://127.0.0.1:8001/poster-prompt-pitch/app")
MEASURE_ONLY = bool(os.getenv("REQUEST_SAVINGS_MEASURE_ONLY"))
N = 10
results = {}

INIT = """
window.__hidden = false;
Object.defineProperty(document, 'hidden', { get: () => window.__hidden });
Object.defineProperty(document, 'visibilityState', { get: () => window.__hidden ? 'hidden' : 'visible' });
window.__manage = { running: 0, peak: 0, total: 0 };
const realFetch = window.fetch;
window.fetch = async (input, init) => {
  if (!String(init?.body ?? '').includes('"p_action":"manage"')) return realFetch(input, init);
  const m = window.__manage;
  m.total++; m.peak = Math.max(m.peak, ++m.running);
  try {
    await new Promise(resolve => setTimeout(resolve, 30));
    return await realFetch(input, init);
  } finally { m.running--; }
};
"""


def check(condition, detail):
    if not MEASURE_ONLY:
        assert condition, detail


class Backend:
    def __init__(self, browser):
        self.poster = {"id": "00000000-0000-4000-8000-000000000001", "code": "123456", "revision": 1,
                       "state": {"language": "he", "values": {"poster-project": "מיזם"}, "media": {}, "design": {}}}
        self.group = {"linked": True, "number": 1, "name": "קבוצה", "members": ["דנה"], "proposal": {},
                      "version": 1, "fields": [], "topics": []}
        self.modules = {}
        self.calls = []
        self.fail_save = False
        self.errors = []
        self.context = browser.new_context(service_workers="block", viewport={"width": 1280, "height": 900})
        self.context.add_init_script(INIT)
        self.context.route(re.compile(r"^https?://(?!127\.0\.0\.1)"), self.handle)
        self.page = self.context.new_page()
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))

    def handle(self, route):
        path = urlsplit(route.request.url).path
        name = path.rsplit("/", 1)[-1]
        if path.endswith("/auth/v1/user"):
            self.calls.append("auth")
            return route.fulfill(json={"id": "u-1"})
        if "/rest/v1/rpc/" not in path:
            return route.abort()
        body = route.request.post_data_json or {}
        action, p = body.get("p_action"), body.get("p") or {}
        self.calls.append(f"{name}:{action}")
        if name == "get_current_app_user":
            return route.fulfill(json=[{"auth_user_id": "u-1", "is_active": True, "role": "instructor", "permissions": {}}])
        if name == "central_poster_check_access":
            return route.fulfill(json={"ok": True})
        if name == "central_poster_end_session":
            return route.fulfill(status=204)
        if action == "manage":
            return route.fulfill(json={"activities": [], "name": "בדיקה"})
        if name == "central_poster":
            if action == "save":
                if self.fail_save:
                    return route.fulfill(status=503, json={})
                if p["revision"] != self.poster["revision"]:
                    return route.fulfill(json={"error": "conflict"})
                self.poster["state"] = copy.deepcopy(p["state"])
                self.poster["revision"] += 1
            return route.fulfill(json=self.poster)
        if name == "research_group_workspace":
            if action == "available":
                return route.fulfill(json={"available": True})
            if action == "save":
                if self.fail_save:
                    return route.fulfill(status=503, json={})
                self.group.update(name=p["name"], members=p["members"], proposal=p["proposal"], version=p["version"] + 1)
            return route.fulfill(json=self.group)
        if name == "biomimicry_project_module":
            entry = self.modules.setdefault(p["module"], {"schemaVersion": 1, "revision": 0, "status": "not_started", "state": {}})
            if action == "save":
                entry.update(revision=entry["revision"] + 1, status=p["status"], state=p["state"])
            return route.fulfill(json=entry)
        return route.fulfill(json={"schools": []})

    def count(self, call):
        return self.calls.count(call)

    def enter(self, program="premium"):
        self.page.goto(f"{BASE}/{program}/hub/?mode=cloud")
        self.page.locator("#group-code").fill("123456")
        self.page.get_by_role("button", name="כניסה", exact=True).click()
        expect(self.page.locator(".spacetech-group-header")).to_be_visible(timeout=15000)

    def visibility(self, hidden, focus=False):
        self.page.evaluate("""([hidden, focus]) => {
          window.__hidden = hidden;
          document.dispatchEvent(new Event('visibilitychange'));
          if (focus) window.dispatchEvent(new Event('focus'));
        }""", [hidden, focus])

    def minutes(self, n):
        for _ in range(n):
            self.page.clock.fast_forward(60000)
            self.page.wait_for_timeout(60)

    def close(self):
        assert not self.errors, self.errors
        self.context.close()


def management(browser):
    b = Backend(browser)
    b.context.route("**/spacetech/poster-dashboard-login.js", lambda r: r.fulfill(
        content_type="text/javascript", body="export const dashboardLogin = async () => 'synthetic-token';"))
    b.page.goto(f"{BASE}/")
    b.page.locator("#management-toggle").click()
    expect(b.page.locator("#management-panel")).to_be_visible(timeout=15000)
    b.page.wait_for_function("window.__manage.total > 2 && window.__manage.running === 0")
    stats = b.page.evaluate("window.__manage")
    results["loadScopes peak concurrency"] = f"{stats['peak']} of {stats['total']}"
    check(stats["peak"] == 2, stats)
    b.close()


def poster(browser):
    b = Backend(browser)
    b.page.clock.install()
    b.enter()
    b.page.locator("[data-step=poster]").click()
    field = b.page.locator("#poster-project")
    expect(field).to_have_value("מיזם")
    status = b.page.locator(".poster-cloud-toolbar [role=status]")
    field.fill("מיזם חדש")
    for _ in range(N):
        assert b.page.evaluate("posterEditor.markChanged(), posterEditor.flush()")
    expect(status).to_have_text("נשמר")
    results["poster writes"] = b.count("central_poster:save")
    check(results["poster writes"] == 1, results)
    assert b.page.evaluate("window.dispatchEvent(new Event('beforeunload', {cancelable: true}))")

    b.fail_save = True
    field.fill("נכשל")
    assert not b.page.evaluate("posterEditor.flush()")
    b.fail_save = False
    before = b.count("central_poster:save")
    field.fill("מיזם חדש")
    assert b.page.evaluate("posterEditor.flush()")
    assert b.count("central_poster:save") == before + 1, "a save after a failure must be sent"

    b.page.wait_for_timeout(200)
    initial_loads = b.count("central_poster:load")
    before = b.count("central_poster_check_access:None")
    b.visibility(True)
    b.minutes(5)
    results["polls in 5 hidden minutes"] = b.count("central_poster_check_access:None") - before
    check(results["polls in 5 hidden minutes"] == 0, results)
    before = b.count("central_poster_check_access:None")
    b.visibility(False, focus=True)
    b.page.wait_for_timeout(300)
    results["rechecks on return"] = b.count("central_poster_check_access:None") - before
    check(results["rechecks on return"] == 1, results)
    before = b.count("central_poster_check_access:None")
    b.minutes(1)
    b.page.wait_for_timeout(200)
    assert b.count("central_poster_check_access:None") == before + 1
    assert b.count("central_poster:load") == initial_loads
    b.close()


def staff_idle(browser):
    b = Backend(browser)
    b.context.route("**/core/cloud/management-handoff.js", lambda r: r.fulfill(content_type="text/javascript", body="""
      export const readManagementSelection = () => null, notifyManagementChanged = () => {}, openManagement = () => {};
      export const receiveManagement = async () => ({ token: 'synthetic-token' });"""))
    b.page.clock.install()
    b.page.goto(f"{BASE}/premium/?mode=cloud&view=management")
    b.page.wait_for_load_state("networkidle")
    assert b.count("central_poster:manage") >= 1
    before = b.count("auth")
    b.visibility(True)
    b.minutes(3)
    check(b.count("auth") == before, "staff polling while hidden")
    b.page.clock.fast_forward(14 * 60000)
    b.page.wait_for_url(lambda url: "view=management" not in url, timeout=10000)
    b.close()


def research_group(browser):
    b = Backend(browser)
    b.enter()
    form = b.page.locator("form.group-details")
    name = form.locator("[name=groupName]")
    submit = form.locator("button[type=submit]")

    def edit(value):
        name.fill(value)
        submit.click()
        expect(submit).to_be_enabled()

    for i in range(N):
        edit("קבוצה חדשה" + " " * (i % 2))
        expect(form.locator("output")).to_have_text("נשמר")
    results["research group writes"] = b.count("research_group_workspace:save")
    check(results["research group writes"] == 1, results)
    expect(b.page.locator(".hub-project")).to_contain_text("קבוצה חדשה")
    b.fail_save = True
    edit("אחר")
    expect(form.locator("output")).to_contain_text("השמירה לא הצליחה")
    b.fail_save = False
    before = b.count("research_group_workspace:save")
    edit("קבוצה חדשה")
    expect(form.locator("output")).to_have_text("נשמר")
    assert b.count("research_group_workspace:save") == before + 1
    b.close()


def project(browser):
    b = Backend(browser)
    b.enter("biomimicry-elementary")
    b.page.goto(f"{BASE}/biomimicry-elementary/product/?mode=cloud")
    field = b.page.locator(".bio-workspace textarea:visible, .bio-workspace input[type=text]:visible, .bio-workspace .module-field input:visible").first
    expect(field).to_be_visible(timeout=15000)
    status = b.page.locator("p.module-shell-status[role=status]").first
    field.fill("תשובה")
    expect(status).to_have_text("נשמר בענן")
    for _ in range(3):
        field.dispatch_event("input")
        expect(status).to_have_text("נשמר בענן")
    results["project writes (4 edits)"] = b.count("biomimicry_project_module:save")
    check(results["project writes (4 edits)"] == 1, results)
    b.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    for scenario in (management, poster, staff_idle, research_group, project):
        scenario(browser)
    browser.close()
for key, value in results.items():
    print(f"{key}: {value}")
print("PASS request savings in the browser")
