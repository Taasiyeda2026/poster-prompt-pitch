"""Exercise the real browsers and routes against two synthetic SpaceTech groups."""
import copy
import os
import re

from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("SPACETECH_CENTRAL_URL", "http://127.0.0.1:8091/poster-prompt-pitch/app")
groups = {
    code: {
        "id": f"00000000-0000-4000-8000-00000000000{index}",
        "code": code,
        "revision": 1,
        "state": {"language": "he", "values": {"poster-project": title}, "media": {}, "design": {}},
    }
    for index, (code, title) in enumerate((("123456", "קבוצה ראשונה"), ("654321", "קבוצה שנייה")), 1)
}
sessions = {}


def rpc(route):
    request = route.request.post_data_json
    action, params = request["p_action"], request["p"]
    session = params.get("session")
    if action == "resume" and params.get("code") in groups:
        group = groups[params["code"]]
        sessions[session] = group["id"]
    else:
        group = next((value for value in groups.values() if value["id"] == params.get("id")), None)
        if not group or sessions.get(session) != group["id"]:
            route.fulfill(json={"error": "denied"})
            return
    if action == "save":
        if group["revision"] != params["revision"]:
            route.fulfill(json={"error": "conflict"})
            return
        group["state"] = copy.deepcopy(params["state"])
        group["revision"] += 1
    route.fulfill(json=group)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    page = browser.new_page(service_workers="block")
    page.route("**/rest/v1/rpc/spacetech_poster", rpc)
    central_rpc = []
    page.route("**/rest/v1/rpc/central_poster", lambda route: (central_rpc.append(route.request.url), route.abort()))
    page.goto(f"{BASE}/spacetech/hub/")
    page.locator("#group-code").fill("123456")
    page.get_by_role("button", name="כניסה", exact=True).click()
    expect(page.get_by_text("קוד: 123456")).to_be_visible()

    page.locator("main a[href*='/research/']").click()
    expect(page.locator("#research-sheet")).to_be_visible()
    page.goto(f"{BASE}/spacetech/?mode=cloud")
    expect(page.locator("#poster-project")).to_have_value("קבוצה ראשונה")
    page.locator("[data-tab=content]").click()
    with page.context.expect_page() as popup:
        page.locator("#poster-visualization").click()
    wizard = popup.value
    expect(wizard).to_have_url(re.compile(r"/prompt\.html\?posterBrief="))
    assert wizard.evaluate("KEY").endswith(groups["123456"]["id"])
    assert wizard.evaluate("state.values.name") == "קבוצה ראשונה"
    wizard.close()
    page.goto(f"{BASE}/spacetech/prompt/?mode=cloud")
    expect(page).to_have_url(re.compile(r"/prompt\.html\?mode=cloud$"))
    assert page.evaluate("KEY").endswith(groups["123456"]["id"])

    page.goto(f"{BASE}/spacetech/pitch/?mode=cloud")
    first_role = page.locator("input[id^=pitch-role-]").first
    first_role.fill("מציגה מקבוצה ראשונה")
    page.get_by_role("button", name="שמירה בענן").click()
    expect(page.get_by_text("נשמר בענן")).to_be_visible()
    page.reload()
    expect(first_role).to_have_value("מציגה מקבוצה ראשונה")
    assert groups["123456"]["state"]["values"]["poster-project"] == "קבוצה ראשונה"

    page.goto(f"{BASE}/spacetech/?mode=cloud")
    expect(page.locator("#poster-editor-home")).to_have_attribute("href", re.compile(r"/hub/\?mode=cloud$"))
    page.locator("#poster-project").fill("קבוצה ראשונה מעודכן")
    expect(page.get_by_text("נשמר", exact=True)).to_be_visible()
    assert "pitch" in groups["123456"]["state"]["modules"]

    page.goto(f"{BASE}/spacetech/hub/")
    page.get_by_role("button", name="יציאה מהקבוצה").click()
    page.locator("#group-code").fill("654321")
    page.get_by_role("button", name="כניסה", exact=True).click()
    expect(page.get_by_text("קוד: 654321")).to_be_visible()
    page.goto(f"{BASE}/spacetech/prompt/?mode=cloud")
    expect(page).to_have_url(re.compile(r"/prompt\.html\?mode=cloud$"))
    assert page.evaluate("KEY").endswith(groups["654321"]["id"])
    page.goto(f"{BASE}/spacetech/pitch/?mode=cloud")
    expect(first_role).to_have_value("")
    assert "modules" not in groups["654321"]["state"]
    assert not central_rpc
    print("PASS shared SpaceTech code, four routes, save/reload, and two-group isolation")
