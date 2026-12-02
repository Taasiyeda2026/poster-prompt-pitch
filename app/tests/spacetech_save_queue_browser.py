"""Exercise SpaceTech autosave during a slow failed request with a synthetic backend."""
import os

from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("SPACETECH_CENTRAL_URL", "http://127.0.0.1:8091/poster-prompt-pitch/app")
POSTER_ID = "00000000-0000-4000-8000-000000000001"
poster = {"id": POSTER_ID, "code": "123456", "revision": 1,
          "state": {"language": "he", "values": {"poster-project": "Fixture"}, "media": {}, "design": {}}}
held = []
saved_titles = []


def rpc(route):
    request = route.request.post_data_json
    if request["p_action"] == "save":
        params = request["p"]
        saved_titles.append(params["state"]["values"]["poster-project"])
        if len(saved_titles) == 1:
            held.append(route)
            return
        assert params["revision"] == poster["revision"]
        poster["revision"] += 1
        poster["state"] = params["state"]
    route.fulfill(json=poster)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page(service_workers="block")
    page.route("https://szinlhjuwyiyszdpsdop.supabase.co/**", lambda route: route.abort())
    page.route("**/rest/v1/rpc/spacetech_poster", rpc)
    page.route("**/rest/v1/rpc/spacetech_poster_recovery", lambda route: route.fulfill(json={"recoveryKey": "12" * 32}))
    page.goto(f"{BASE}/spacetech/?mode=cloud")
    page.locator("#group-code").fill("123456")
    page.get_by_role("button", name="כניסה", exact=True).click()
    field = page.locator("#poster-project")
    expect(field).to_have_value("Fixture")

    def queue(title):
        field.fill(title)
        page.evaluate("() => { void window.posterEditor.save(); }")

    with page.expect_request(lambda request: request.method == "POST"
                             and request.url.endswith("/spacetech_poster")
                             and request.post_data_json["p_action"] == "save"):
        queue("first")
    for title in ("second", "third", "latest"):
        queue(title)
    assert len(held) == 1
    held[0].fulfill(status=500, json={"code": "57014"})
    expect(page.get_by_text("נשמר", exact=True)).to_be_visible(timeout=10000)
    assert saved_titles == ["first", "latest"], saved_titles
    assert not page.evaluate("window.posterEditor.hasUnsavedChanges()")
    page.reload()
    expect(field).to_have_value("latest")
    print("PASS failed save with 3 queued snapshots sends only the newest and persists it")
