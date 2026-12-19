"""Exercise real poster entry points with isolated group, staff and media fixtures."""
import base64
import hashlib
import os
import re

import fitz
from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("POSTER_TEST_BASE", "http://127.0.0.1:8067/app")
COURSES = ["spacetech", "premium", "artificial-intelligence", "applied-ai",
           "biomimicry-elementary", "biomimicry-middle", "rokhim-olam"]
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ1sAAAAASUVORK5CYII=")
HASH = hashlib.sha256(PNG).hexdigest()
NAMES = ["نور", "יואב"]
ACTIVITY = {"id": "fixture-a", "school": "אלזהרא", "schoolId": "1860",
            "classGroup": "כיתה ח׳2", "season": "school_2027"}
WORDS = {
    "he": ["יצירת פוסטר חדש", "המשך עבודה על פוסטר", "כניסת מדריכים", "צפייה", "עריכה"],
    "ar": ["إنشاء ملصق جديد", "متابعة العمل على ملصق", "دخول المرشدين", "عرض", "تحرير"],
}


def run(browser, program, lang, *, base=BASE):
    _, resume, _, _, _ = WORDS[lang]
    expected_school = "الزهراء" if lang == "ar" else "אלזהרא"
    expected_class = "الصف الثامن 2" if lang == "ar" else "כיתה ח׳2"
    url = f"{base}/{program}/?mode=cloud&lang={lang}"
    state = {"values": {}, "media": {}, "modules": {}}
    record = {"id": "6944811f-f77a-40b3-baa5-ec18e86da137", "activityId": ACTIVITY["id"],
              "program": program, "code": "123456", "revision": 0, "schoolId": "1860",
              "schoolDefault": ACTIVITY["school"], "classDefault": ACTIVITY["classGroup"],
              "updatedAt": "2026-12-01T10:00:00Z", "state": state}
    media = {HASH: PNG}
    errors = []

    def rpc(route):
        data = route.request.post_data_json
        action, params = data["p_action"], data["p"]
        headers = route.request.headers
        if action == "activities":
            return route.fulfill(json={"activities": [ACTIVITY]})
        if action == "create":
            assert params["participants"] == NAMES, params
            state["participants"] = params["participants"]
        elif action == "manage":
            assert headers.get("authorization") == "Bearer test-staff"
            summary = {k: v for k, v in record.items() if k != "state"}
            return route.fulfill(json={"admin": True, "activities": [{**ACTIVITY, "posters": [summary]}]})
        elif action == "save":
            assert params["revision"] == record["revision"]
            assert all(value in media for value in params["state"]["media"].values())
            # Project workspaces merge server-owned modules on the server.
            if "modules" not in params["state"] and "modules" in state:
                params["state"]["modules"] = state["modules"]
            record["revision"] += 1
            state.clear()
            state.update(params["state"])
        elif action not in ("resume", "load"):
            return route.fulfill(json={})
        assert headers.get("authorization") == "Bearer test-staff" or params.get("session"), action
        return route.fulfill(json=record)

    def serve_media(route):
        if route.request.method == "PUT":
            data = route.request.post_data_buffer
            media[hashlib.sha256(data).hexdigest()] = data
            return route.fulfill(status=204)
        key = route.request.url.split("=")[-1]
        match = re.search(r"[?&]image=([a-f0-9]{64})", route.request.url)
        return route.fulfill(body=media.get(match[1] if match else key, PNG), content_type="image/png")

    def page_for():
        context = browser.new_context(service_workers="block", viewport={"width": 1500, "height": 1100})
        context.add_init_script("window.print=()=>{window.printInvoked=true}")
        context.route("**/rest/v1/rpc/*", lambda r: r.fulfill(json={}))
        context.route(re.compile(r"/rest/v1/rpc/(central|spacetech)_poster$"), rpc)
        context.route("**/functions/v1/*poster-media?**", serve_media)
        context.route("**/functions/v1/spacetech-media?**", serve_media)
        context.route(re.compile(r"/(?:poster-)?dashboard-login\.js(?:\?|$)"),
                      lambda r: r.fulfill(content_type="text/javascript",
                                          body="export const dashboardLogin=async()=> 'test-staff'"))
        context.route("**/auth/v1/user", lambda r: r.fulfill(json={"id": "fixture-u"}))
        context.route("**/rest/v1/rpc/get_current_app_user", lambda r: r.fulfill(json=[
            {"auth_user_id": "fixture-u", "is_active": True, "role": "admin", "permissions": {}}]))
        page = context.new_page()
        page.set_default_timeout(7000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("dialog", lambda d: (errors.append(d.message), d.dismiss()))
        return page

    page = page_for()
    page.goto(url + "&view=create")
    page.locator("#poster-access form input").fill("1234")
    page.locator("#poster-access form button[type=submit]").click()
    expect(page.locator("#poster-access form select")).to_have_value(ACTIVITY["id"])
    page.locator("#poster-access form input").fill("، ".join(NAMES))
    page.locator("#poster-access form button[type=submit]").click()
    page.wait_for_function("!document.getElementById('wrap').hidden && document.querySelectorAll('#pcf input').length === 2")
    expect(page.locator("#poster-school")).to_have_value(expected_school)
    expect(page.locator("#poster-class")).to_have_value(expected_class)
    assert page.locator("#pcf input").evaluate_all("inputs=>inputs.map(input=>input.value)") == NAMES
    if program == "rokhim-olam":
        page.locator("[data-tab=content]").click()
        hint = "ما المشكلة التي حدّدناها؟" if lang == "ar" else "מה הבעיה שזיהינו?"
        expect(page.locator("#panel-hint-prob")).to_contain_text(hint)
        expect(page.locator("#fill-list")).not_to_contain_text("[object Object]")
        page.locator("[data-tab=students]").click()
    page.locator("#panel-poster-class").fill("Custom class")
    page.locator("#pcf input").first.fill("نورا")
    page.evaluate("""() => {
      const border = document.getElementById('border-color');
      border.value='#875bcc'; border.dispatchEvent(new Event('input', { bubbles:true }));
      openTab('design');
    }""")
    gallery = page.locator("#poster-background-gallery")
    expect(gallery.locator('input[type=file]')).to_have_count(0)
    expect(page.locator("#poster-background-gallery + label input[type=file]")).to_have_count(0)
    option = gallery.locator("button[data-background-id]").last
    option.click()
    expect(option).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("window.posterEditor.flush()")
    assert "background" not in state["media"]
    assert state["design"]["bgId"] == option.get_attribute("data-background-id")
    assert state["language"] == lang and state["design"]["borderColor"] == "#875bcc"
    assert state["values"]["poster-class"] == "Custom class"
    assert state["participants"] == ["نورا", "יואב"]
    page.context.close()

    # Simulate historical state and active module drafts alongside the new poster design.
    state["values"]["historicalAnswer"] = "Legacy answer"
    state["modules"] = {key: {"state": {"fixture": f"Saved {key}"}}
                        for key in ("research", "product", "prompt", "pitch", "presentation")}
    state["media"].update(main=HASH, logo=HASH)

    page = page_for()
    for path_language in [lang, "he" if lang == "ar" else "ar"]:
        if path_language == lang:
            page.goto(url + "&view=home" if program != "spacetech" else f"{base}/spacetech/?lang={lang}")
            if program == "spacetech":
                page.get_by_role("button", name="המשך תהליך החקר" if lang=="he" else "متابعة عملية البحث").click()
                page.locator("#group-code").fill("123456")
                page.locator("#group-code").press("Enter")
                page.locator('[data-step="poster"]').click()
            else:
                page.get_by_role("button", name=resume, exact=True).click()
                page.locator("#poster-access form input").fill("123456")
                page.locator("#poster-access form button[type=submit]").click()
            expect(page.locator("#poster-class")).to_have_value("Custom class")
            expect(page.locator("#pcf input").first).to_have_value("نورا")
            continue
        mode = "" if program == "spacetech" else "mode=cloud&view=home&"
        page.goto(f"{base}/{program}/?{mode}lang={path_language}")
        page.get_by_role("button", name=WORDS[path_language][2], exact=True).click()
        page.locator("#poster-access form button[type=submit]").click()
    panel = page.locator(".poster-details").first
    expect(panel.locator("summary").first).to_be_visible()
    panel.locator("summary").click()
    expect(panel).to_contain_text("Legacy answer")
    for module in state["modules"]:
        expect(panel).to_contain_text(f"Saved {module}")
    assert panel.locator("div[lang]").first.get_attribute("lang") == lang
    page.locator(".pm-card button[data-translation-key=צפייה]").first.click()
    expect(page.locator("#poster-class")).to_have_value("Custom class")
    expect(page.locator("#poster-school")).to_have_value(expected_school)
    assert page.evaluate("document.documentElement.lang") == lang
    expect(page.locator('#wrap')).to_be_visible()
    assert page.evaluate("document.getElementById('poster').inert")
    page.wait_for_function("['approved-bg-image', 'img-main', 'school-logo-img'].every(id => document.getElementById(id).naturalWidth > 0)")
    assert page.locator("#border-color").input_value() == "#875bcc"
    assert not page.evaluate("window.posterEditor.hasUnsavedChanges()")
    page.evaluate("window.producePdf()")
    page.wait_for_function("window.printInvoked")
    with fitz.open(stream=page.pdf(print_background=True, prefer_css_page_size=True)) as pdf:
        assert len(pdf) == 1, (program, lang, len(pdf))
        assert 592 < pdf[0].rect.width < 598 and 839 < pdf[0].rect.height < 846
    assert not errors, (program, lang, errors)
    page.context.close()
    print(f"PASS {program} {lang}: create, save, reopen, staff details/design, read-only and A4", flush=True)


def check_editor_transition(browser, program):
    with_context = browser.new_context(service_workers="block")
    try:
        page = with_context.new_page()
        query = '' if program == 'spacetech' else '?mode=cloud&view=home'
        page.goto(f"{BASE}/{program}/{query}")
        page.wait_for_function("window.posterEditor && window.PosterWorkspace")
        expect(page.locator('#poster-access')).to_be_visible()
        result = page.evaluate("""async image => {
          const make = (id, title, images = {}) => ({
            id, draft: { values: { 'poster-project': title }, images }, readOnly: true,
          });
          await posterEditor.open(make('first', 'Previous poster', { main: image }));
          const original = posterTypography.setState.bind(posterTypography);
          let release, started;
          const gate = new Promise(resolve => { release = resolve; });
          const atTypography = new Promise(resolve => { started = resolve; });
          let delayed = false;
          posterTypography.setState = async state => {
            const applying = original(state);
            if (!delayed) {
              delayed = true;
              started();
              await gate;
            }
            return applying;
          };
          const middle = posterEditor.open(make('middle', 'Slow response', { main: image }));
          await atTypography;
          const neutral = !document.querySelector('.poster-loading').hidden
            && getComputedStyle(document.querySelector('#wrap')).visibility === 'hidden'
            && !document.querySelector('#img-main').hasAttribute('src');
          await posterEditor.open(make('last', 'Current poster'));
          release();
          await middle;
          return {
            neutral, title: document.querySelector('#poster-project').value,
            staleImage: document.querySelector('#img-main').hasAttribute('src'),
            ready: document.querySelector('.poster-loading').hidden,
          };
        }""", 'data:image/png;base64,' + base64.b64encode(PNG).decode())
        assert result == {'neutral': True, 'title': 'Current poster', 'staleImage': False, 'ready': True}, result
        print(f'PASS {program}: loading hides the previous poster and an older open cannot replace the current one', flush=True)
    finally:
        with_context.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
        for program in os.getenv("POSTER_TEST_COURSES", ",".join(COURSES)).split(","):
            for lang in ("he", "ar"):
                run(browser, program, lang)
        for program in ('spacetech', 'premium'):
            check_editor_transition(browser, program)
        browser.close()
