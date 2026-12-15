"""Management navigation: the entry exists only on the course picker, and the management panel is compact and consistent for every role."""
import json
import os

from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("SPACETECH_CENTRAL_URL", "http://127.0.0.1:8001/poster-prompt-pitch/app")
ACTIVITY = {"id": "a1", "name": "פעילות בדיקה", "groups": [], "posters": [], "season": "school_2027"}


def open_management(browser, role, language, viewport):
    context = browser.new_context(service_workers="block", viewport={"width": viewport[0], "height": viewport[1]})
    errors = []

    def fulfill(route, body, status=200):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(body))

    context.route("**/spacetech/poster-dashboard-login.js",
                  lambda route: route.fulfill(content_type="text/javascript", body="export const dashboardLogin = async () => 'synthetic-token';"))
    context.route("**/auth/v1/user", lambda route: fulfill(route, {"id": "u-1"}))
    context.route("**/rest/v1/rpc/get_current_app_user",
                  lambda route: fulfill(route, [{"auth_user_id": "u-1", "is_active": True, "role": role, "permissions": {}}]))
    context.route("**/rest/v1/rpc/spacetech_poster", lambda route: fulfill(route, {"activities": [], "name": "בדיקה"}))
    context.route("**/rest/v1/rpc/central_poster", lambda route: fulfill(route, {"activities": [], "name": "בדיקה"}))
    context.route("**/rest/v1/rpc/poster_instructor_codes", lambda route: fulfill(route, {"codes": []}))
    context.route("**/rest/v1/rpc/poster_shared_school_logo", lambda route: fulfill(route, {"schools": []}))
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(f"{BASE}/")
    expect(page.locator("#program-nav")).to_be_visible(timeout=15000)
    if language == "ar":
        page.locator("[data-lang=ar]").click()
    return context, page, errors


def inside(page, selector, container):
    return page.evaluate("([s, c]) => Boolean(document.querySelector(s)?.closest(c))", [selector, container])


def check(browser, role, language, viewport):
    context, page, errors = open_management(browser, role, language, viewport)
    tag = (role, language, viewport)
    expect(page.locator("#management-toggle")).to_be_visible()
    assert inside(page, ".language-switch", ".language-bar"), tag
    page.locator("#management-toggle").click()
    expect(page.locator("#management-panel")).to_be_visible(timeout=10000)
    expect(page.locator("#management-toggle")).to_be_hidden()
    assert inside(page, ".language-switch", ".management-title-row"), tag
    assert not page.locator(".language-bar").is_visible(), tag
    expect(page.locator("#management-back")).to_be_visible()
    expect(page.locator("#management-exit")).to_be_visible()
    codes_visible = role in ("admin", "activities_manager")
    assert page.locator("#management-codes-toggle").is_visible() == codes_visible, tag
    if os.getenv("SHOTS"):
        page.screenshot(path=f"{os.getenv('SHOTS')}/management-{role}-{language}-{viewport[0]}.png")
    rows = page.evaluate("() => new Set([...document.querySelectorAll('.management-actions button')].filter(b => b.offsetParent).map(b => Math.round(b.getBoundingClientRect().top))).size")
    if viewport[0] >= 900:
        assert rows == 1, (tag, "actions wrap", rows)
    heights = page.evaluate("() => [...document.querySelectorAll('.management-actions button')].filter(b => b.offsetParent).map(b => Math.round(b.getBoundingClientRect().height))")
    assert max(heights) <= 34, (tag, heights)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), tag
    other = "he" if language == "ar" else "ar"
    page.locator(f"[data-lang={other}]").click()
    heading = page.locator("#management-heading").inner_text()
    assert ("إدارة" in heading) == (other == "ar"), (tag, heading)
    page.locator("#management-back").click()
    expect(page.locator("#management-toggle")).to_be_visible()
    expect(page.locator("#student-panel")).to_be_visible()
    assert inside(page, ".language-switch", ".language-bar"), tag
    page.locator("#management-toggle").click()
    expect(page.locator("#management-toggle")).to_be_hidden()
    page.locator("#management-exit").click()
    expect(page.locator("#management-toggle")).to_be_visible()
    assert not errors, (tag, errors)
    context.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
        for role in ("admin", "activities_manager", "instructor"):
            for language in ("he", "ar"):
                for viewport in ((1280, 800), (390, 844)):
                    check(browser, role, language, viewport)
        browser.close()
    print("PASS management navigation: entry only on course picker, language switch in the title row, compact consistent actions")
