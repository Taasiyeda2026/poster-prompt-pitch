"""Clock-driven sign-in/recovery acceptance; synthetic RPCs only, in GitHub CI."""
import copy
import datetime
import os
from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("SPACETECH_CENTRAL_URL", "http://127.0.0.1:8001/poster-prompt-pitch/app")
MINUTE = 60_000
group = {
    "id": "00000000-0000-4000-8000-000000000081",
    "code": "123456", "revision": 1,
    "state": {"language": "he", "values": {"poster-project": "Synthetic session group"},
              "media": {}, "design": {}},
}
sessions, calls = {}, []
offline = False

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    page = browser.new_page(service_workers="block")
    page.clock.install()

    def rpc(route):
        request = route.request.post_data_json
        action, params = request["p_action"], request["p"]
        assert params["program"] == "premium"
        calls.append(action)
        now = page.evaluate("Date.now()")
        token = params.get("session")
        if action == "resume" and params.get("code") == group["code"]:
            sessions[token] = now + 90 * MINUTE
        elif token not in sessions or sessions[token] <= now or params.get("id") != group["id"]:
            route.fulfill(json={"error": "denied"})
            return
        if action == "session_end":
            sessions.pop(token, None)
            route.fulfill(json={"ended": True})
            return
        if action == "session_touch":
            sessions[token] = now + 90 * MINUTE
        if action == "save":
            if offline:
                route.fulfill(json={"error": "network"})
                return
            if params["revision"] != group["revision"]:
                route.fulfill(json={"error": "conflict"})
                return
            group["state"] = copy.deepcopy(params["state"])
            group["revision"] += 1
        result = copy.deepcopy(group)
        result["_session"] = {
            "expiresAt": datetime.datetime.fromtimestamp(
                sessions[token] / 1000, datetime.timezone.utc).isoformat(),
            "serverTime": datetime.datetime.fromtimestamp(
                now / 1000, datetime.timezone.utc).isoformat(),
        }
        route.fulfill(json=result)

    page.route("**/rest/v1/rpc/central_poster", rpc)
    page.route("**/rest/v1/rpc/central_poster_end_session",
               lambda route: route.fulfill(json={"ended": True}))
    page.route("**/functions/v1/**", lambda route: route.fulfill(status=403, json={"error": "denied"}))
    page.goto(f"{BASE}/premium/hub/?mode=cloud")
    page.locator("#group-code").fill(group["code"])
    page.get_by_role("button", name="כניסה", exact=True).click()
    expect(page.get_by_text("קוד: 123456")).to_be_visible()
    initial_resumes = calls.count("resume")
    for module in ("research", "prompt", "pitch", "research"):
        page.goto(f"{BASE}/premium/{module}/?mode=cloud&lang=ar")
        expect(page.locator(".module-shell-main")).to_be_visible()
        expect(page.locator("#group-code")).to_have_count(0)
        assert "access_token" not in page.url and "session=" not in page.url
    page.reload()
    expect(page.locator("textarea").first).to_be_visible()
    assert calls.count("resume") == initial_resumes
    # Navigation/reload/polling must not create any activity-renewal request.
    assert calls.count("session_touch") == 0

    page.clock.fast_forward(85 * MINUTE + 1000)
    expect(page.locator("dialog[open]")).to_be_visible()
    expect(page.locator("#poster-session-lock-title")).to_contain_text("الجلسة")
    page.locator("dialog[open] button").first.click()
    page.clock.run_for(500)
    expect(page.locator("dialog[open]")).to_have_count(0)
    assert calls.count("session_touch") > 0

    # The cloud now fails. The final answer must survive the idle lock and reauth.
    offline = True
    answer = "טיוטת בדיקה לפני נעילה – مسودة قبل الإغلاق"
    page.locator("textarea").first.fill(answer)
    page.clock.run_for(2500)
    page.clock.fast_forward(90 * MINUTE + 1000)
    expect(page.locator("#group-code")).to_be_visible(timeout=25000)
    assert group["state"].get("modules", {}).get("research", {}).get("state", {}) != answer
    offline = False
    page.locator("#group-code").fill(group["code"])
    page.get_by_role("button", name="دخول", exact=True).click()
    expect(page.locator("textarea").first).to_have_value(answer)
    assert calls.count("resume") == initial_resumes + 1
    page.goto(f"{BASE}/premium/research/?mode=cloud&lang=he")
    expect(page.locator("textarea").first).to_have_value(answer)
    page.clock.fast_forward(85 * MINUTE + 1000)
    expect(page.locator("#poster-session-lock-title")).to_contain_text("התחברות")
    page.locator("dialog[open] button").nth(1).click()
    expect(page.locator("#group-code")).to_be_visible()
    browser.close()
print("PASS single group sign-in, module/language/reload continuity, 85/90-minute idle lock and encrypted autosave recovery")
