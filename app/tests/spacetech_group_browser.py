"""Exercise the real browsers and routes against two synthetic SpaceTech groups."""
from urllib.parse import urlsplit
import base64
from pathlib import Path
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
    assert urlsplit(BASE).hostname in ("localhost", "127.0.0.1")
    page.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc == urlsplit(BASE).netloc else r.abort())
    page.route("**/rest/v1/rpc/spacetech_poster", rpc)
    here=Path(__file__).resolve()
    spin=next((path for path in (
        Path(os.environ['SPACETECH_PRESENTATION_ROOT']) if os.environ.get('SPACETECH_PRESENTATION_ROOT') else None,
        here.parents[3]/'spin-off',
        here.parents[2]/'spacetech-source',
    ) if path and (path/'presentation.html').is_file() and (path/'presentation-ar.js').is_file()), None)
    assert spin, 'SpaceTech presentation files are missing'
    page.route('https://taasiyeda2026.github.io/spin-off/presentation.html?workspace=1*',
               lambda route:route.fulfill(path=spin/'presentation.html'))
    page.route('https://taasiyeda2026.github.io/spin-off/presentation-ar.js',
               lambda route:route.fulfill(path=spin/'presentation-ar.js',content_type='text/javascript'))
    # Synthetic image media only; never exercise the production bucket.
    pixel = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+ngAAAAASUVORK5CYII=")
    page.route("**/functions/v1/poster-media?*", lambda route: route.fulfill(status=200, content_type="image/png", body=pixel))
    def recover(route):
        params = route.request.post_data_json["p"]
        if sessions.get(params["session"]) != params["id"]:
            route.fulfill(json={"error":"denied"})
        else:
            route.fulfill(json={"recoveryKey":("12" if params["id"]==groups["123456"]["id"] else "34")*32})
    page.route("**/rest/v1/rpc/spacetech_poster_recovery", recover)
    page.route("**/rest/v1/rpc/central_poster_end_session", lambda route: route.fulfill(status=204))
    central_rpc = []
    page.route("**/rest/v1/rpc/central_poster", lambda route: (central_rpc.append(route.request.url), route.abort()))
    for entry in ("", "research/", "prompt/", "pitch/"):
        page.goto(f"{BASE}/spacetech/{entry}?mode=cloud")
        expect(page.locator(".spacetech-group-login #group-code")).to_be_visible()
        expect(page.locator(".module-shell-nav")).to_be_hidden()
    page.goto(f"{BASE}/spacetech/hub/")
    page.locator("#group-code").fill("123456")
    page.get_by_role("button", name="כניסה", exact=True).click()
    expect(page.get_by_text("קוד הקבוצה: 123456")).to_be_visible()

    cards=page.locator('.hub-steps [data-station]')
    expect(cards).to_have_count(10)
    assert cards.evaluate_all("nodes=>nodes.map(el=>el.dataset.step)")==['research']*6+['poster','prompt','pitch','presentation']
    expect(cards.last).to_have_attribute('href',re.compile(r'/spacetech/presentation/'))
    expect(page.locator('[role=progressbar]')).to_have_attribute('aria-valuemax','10')
    cards.last.click()
    frame=page.frame_locator('iframe[title="תרגול קתימב״ה"]')
    frame.locator('#startLessonButton').click()
    frame.locator('#practiceModeButton').click()
    frame.locator('#practiceDiscovery summary').click()
    frame.locator('#nextButton').click()
    expect(page.locator('output').first).to_contain_text('1/6')
    page.locator('.spacetech-header-actions a').click()
    expect(cards).to_have_count(10)
    cards.last.click()
    expect(page.locator('output').first).to_contain_text('1/6')
    expect(frame.locator('body')).to_have_class(re.compile('has-open-rule'))
    page.locator('.spacetech-header-actions a').click()
    groups['123456']['state']['values'].update(research2='تقنية فضائية',use1='خطوة أولى',use2='خطوة ثانية')
    for lang in ['ar','he']:
        page.goto(f"{BASE}/spacetech/pitch/?mode=cloud&lang={lang}")
        parts=page.locator('.pitch-part')
        expect(parts).to_have_count(4)
        assert [parts.nth(i).locator('textarea').count() for i in range(4)]==[3,3,0,1]
        expect(parts.nth(2)).to_contain_text('الفضاء' if lang=='ar' else 'החלל')
        expect(parts.nth(2)).to_contain_text('تقنية فضائية')
        expect(parts.nth(1).locator('textarea').last).to_have_value('خطوة أولى\nخطوة ثانية')
        closing=parts.last.locator('textarea')
        if lang=='ar':
            closing.fill('ختام العرض')
            page.get_by_role('button',name='حفظ في السحابة',exact=True).click()
            expect(page.get_by_text('تم الحفظ في السحابة')).to_be_visible()
        else:
            expect(closing).to_have_value('ختام العرض')
    page.set_viewport_size({'width':390,'height':740})
    page.goto(f"{BASE}/spacetech/presentation/?mode=cloud&lang=ar")
    ar=page.frame_locator('iframe[title="التدريب على العرض"]')
    expect(ar.locator('html')).to_have_attribute('lang','ar')
    expect(ar.locator('#contentTitle')).to_have_text('الحركة')
    ar.locator('.letter-card').first.click()
    for index in range(6):
        ar.locator('#practiceModeButton').click()
        expect(ar.locator('#practiceSentence')).to_have_text(re.compile('[ء-ي]'))
        ar.locator('#anotherSentenceButton').click()
        ar.locator('#practiceDiscovery summary').click()
        assert not re.search('[א-ת]',ar.locator('body').inner_text())
        ar.locator('#nextButton' if index<5 else '#summaryButton').click()
        expect(page.locator('output').first).to_contain_text(f'{index+1}/6')
    expect(ar.locator('#summarySection')).to_contain_text('ملخّص')
    page.locator('.spacetech-header-actions a').click()
    expect(cards).to_have_count(10)
    cards.last.click()
    expect(page.locator('output').first).to_contain_text('6/6')
    page.goto(f"{BASE}/spacetech/hub/?mode=cloud&lang=he")
    page.set_viewport_size({'width':1440,'height':900})
    if os.getenv('SPACETECH_MEETING9_ONLY')=='1':
        print('PASS meeting 9: bilingual pitch, practice and restored progress')
        browser.close()
        raise SystemExit(0)
    cards.first.click()
    expect(page.locator("#research-sheet")).to_be_visible()
    # A hidden poster pane must not lock scrolling on the research worksheet.
    for width, height in ((1440, 900), (390, 740)):
        page.set_viewport_size({"width": width, "height": height})
        assert page.evaluate("getComputedStyle(document.body).overflowY") != "hidden"
        # Expand every section so even a tall desktop viewport requires scrolling.
        for toggle in page.locator("#research-sheet .research-stage-toggle:visible").all():
            if toggle.get_attribute("aria-expanded") == "false":
                toggle.click()
        assert page.evaluate("document.scrollingElement.scrollHeight > innerHeight"), (width, height)
        page.evaluate("window.scrollTo(0, 0)")
        page.mouse.move(width // 2, height // 2)
        page.mouse.wheel(0, 1200)
        page.wait_for_function("window.scrollY > 0")
        page.locator("#research-sheet .research-actions-bottom").scroll_into_view_if_needed()
        assert page.evaluate("window.scrollY > 0"), (width, height)
    page.set_viewport_size({"width": 1440, "height": 900})
    nav = page.locator(".research-lesson-nav")
    expect(nav.locator("button")).to_have_count(3)
    expect(page.locator(".research-stage:visible")).to_have_count(1)
    expect(page.get_by_role("link", name="למאגר הכתבות")).to_have_attribute("target", "_blank")
    page.locator(".research-question:visible").first.locator("textarea").fill("קושי בהשקיה")
    expect(nav.locator('[data-lesson-progress="5"]')).to_have_text("נענו 1/11")
    expect(nav.locator('[data-lesson-progress="6"]')).to_have_text("נענו 0/4")
    resume = page.locator(".research-resume")
    expect(resume).to_contain_text("2")
    resume.scroll_into_view_if_needed()
    if os.getenv("RESEARCH_EVIDENCE"):
        page.screenshot(path=os.path.join(os.environ["RESEARCH_EVIDENCE"], "spin.png"))
    resume.click()
    expect(page.locator('[data-question="2"] input').first).to_be_focused()
    page.get_by_role("button", name="שמירה ומעבר לשלב הבא").click()
    expect(page.locator(".research-stage:visible")).to_have_count(1)
    expect(page.locator('[data-question="6"]')).to_be_visible()
    page.get_by_role("button", name="שמירה ומעבר לשלב הבא").click()
    page.locator('[data-question="12"] textarea').first.fill("רעיון להשקיה")
    expect(page.locator(".research-comparison tbody th").first).to_contain_text("רעיון להשקיה")
    expect(page.locator(".research-comparison select").first).to_have_attribute("aria-label", re.compile("רעיון להשקיה"))
    page.get_by_role("button", name="שמירה ומעבר לשלב הבא").click()
    expect(page.locator(".research-stage:visible")).to_have_count(1)
    expect(page.locator(".research-product-brief")).to_contain_text("קושי בהשקיה")
    page.locator('.research-product-types input[value="smart"]').check()
    page.locator(".research-question:visible").first.locator("textarea").fill("שם שלא ידרוס")
    page.get_by_role("button", name="שמירה ומעבר לשלב הבא").click()
    expect(page.locator(".research-stage:visible")).to_have_count(1)
    page.get_by_role("button", name="שמירה ומעבר לשלב הבא").click()
    expect(page.locator('[data-question="24"]')).to_be_visible()
    expect(page).to_have_url(re.compile('lesson=7'))
    page.locator('[data-question="24"] textarea').fill('סיכום שנשמר במפגש שבע')
    page.get_by_role("button", name="שמירה ומעבר לשלב הבא").click()
    expect(page.locator('#research-sheet')).to_be_hidden()
    assert groups["123456"]["state"]["research"]["q24-0"]=='סיכום שנשמר במפגש שבע'
    page.locator('.spacetech-header-nav a').nth(1).click()
    expect(page).to_have_url(re.compile(r"/prompt\.html\?mode=cloud"))
    expect(page.locator(".spacetech-header-nav [aria-current=page]")).to_have_accessible_name("פרומפט")
    handoff = page.locator("#project-image-handoff")
    expect(handoff).to_be_hidden()
    # The prompt fields are shown only after the required domain selection.
    page.locator('label.chip').filter(has=page.locator('input[data-group="domain"]')).first.click()
    page.wait_for_function("state.values.name === 'קבוצה ראשונה'")
    expect(page.locator("#name")).to_have_value("קבוצה ראשונה")
    page.locator(".kind-field input").first.check()
    page.locator("#name").fill("תיק חכם")
    page.locator("#purpose").fill("מסייע לשמור על ציוד אישי")
    page.locator("#next").click()
    page.locator("#appearance").fill("חיישן קטן בחלק העליון ונורית חיווי בחזית")
    page.locator("#next").click()
    expect(handoff).to_be_visible()
    page.get_by_role("button", name="המשך לפוסטר חקר").click()
    expect(page).to_have_url(re.compile(r"/spacetech/\?mode=cloud"))
    expect(page.locator("#research-sheet")).to_be_hidden()
    expect(page.locator("#problem")).to_have_value("קושי בהשקיה")
    expect(page.locator("#poster-project")).to_have_value("קבוצה ראשונה")
    expect(page.locator("#solution-type")).to_have_value("smart")
    page.locator("[data-tab=content]").click()
    page.locator("#poster-visualization").click()
    expect(page).to_have_url(re.compile(r"/prompt\.html\?posterBrief="))
    expect(page.locator(".spacetech-header-nav [aria-current=page]")).to_have_accessible_name("פרומפט")
    assert page.evaluate("KEY").endswith(groups["123456"]["id"])
    # A later student edit must survive both prompt re-entry paths.
    assert page.evaluate("state.values.name") == "תיק חכם"
    page.goto(f"{BASE}/spacetech/prompt/?mode=cloud")
    expect(page).to_have_url(re.compile(r"/prompt\.html\?mode=cloud$"))
    assert page.evaluate("KEY").endswith(groups["123456"]["id"])
    page.wait_for_function("state.values.name === 'תיק חכם'")
    expect(page.locator("#project-image-handoff")).to_be_hidden()
    page.locator("#next").click()
    page.locator("#next").click()
    expect(page.locator("#project-image-handoff")).to_be_visible()
    expect(page.locator("#prompt-cloud-sync")).to_be_visible()
    # Wait for the actual cloud save RPC; the "saved" label may still reflect
    # the initial load while the debounced save is waiting to run.
    with page.expect_response(
        lambda response: "/rest/v1/rpc/spacetech_poster" in response.url
        and response.request.method == "POST"
        and response.request.post_data_json.get("p_action") == "save"
    ) as cloud_save:
        page.evaluate("state.values.appearance = 'חיישן בצד המוצר'; save()")
    assert cloud_save.value.ok
    expect(page.locator("#prompt-cloud-sync")).to_contain_text("טיוטת ההדמיות נשמרה בענן")
    assert groups["123456"]["state"]["modules"]["prompt"]["state"]["spacetechWizard"]["values"]["appearance"] == "חיישן בצד המוצר"
    page.evaluate("localStorage.removeItem(KEY); localStorage.removeItem(KEY+':cloud-wizard-baseline')")
    page.reload()
    expect(page.locator("#project-image-handoff")).to_be_hidden()
    page.wait_for_function("state.values.appearance === 'חיישן בצד המוצר'")
    page.locator("#next").click()
    page.locator("#next").click()
    expect(page.locator("#project-image-handoff")).to_be_visible()
    page.locator("#prompt-image-main").set_input_files({"name":"test.png","mimeType":"image/png","buffer":pixel})
    page.locator("#project-image-handoff").get_by_role("button", name="שמירה בפוסטר").click()
    expect(page.get_by_text("ההדמיות נשמרו בפוסטר.")).to_be_visible()
    assert re.fullmatch(r"[0-9a-f]{64}", groups["123456"]["state"]["media"]["main"])
    expect(page.locator("#prompt-image-main")).to_be_disabled()
    
    page.goto(f"{BASE}/spacetech/pitch/?mode=cloud")
    first_role = page.locator("input[id^=pitch-role-]").first
    first_role.fill("מציגה מקבוצה ראשונה")
    page.locator("#pitch-rehearsal-roles").check()
    page.get_by_role("button", name="שמירה בענן").click()
    expect(page.get_by_text("נשמר בענן")).to_be_visible()
    page.reload()
    expect(first_role).to_have_value("מציגה מקבוצה ראשונה")
    expect(page.locator("#pitch-rehearsal-roles")).to_be_checked()
    assert groups["123456"]["state"]["values"]["poster-project"] == "קבוצה ראשונה"
    expect(page.locator(".spacetech-header-nav [aria-current=page]")).to_have_accessible_name("פיץ׳")
    first_role.fill("טיוטה לפני מעבר")
    page.locator(".spacetech-header-nav a").nth(2).click()
    expect(page.locator(".spacetech-header-nav [aria-current=page]")).to_have_accessible_name("פוסטר חקר")
    assert "טיוטה לפני מעבר" in groups["123456"]["state"]["modules"]["pitch"]["state"]["roles"].values()

    page.goto(f"{BASE}/spacetech/?mode=cloud")
    expect(page.locator("#poster-editor-home")).to_have_attribute("href", re.compile(r"/hub/\?mode=cloud$"))
    page.locator("#poster-project").fill("קבוצה ראשונה מעודכן")
    expect(page.get_by_text("נשמר", exact=True)).to_be_visible()
    assert "pitch" in groups["123456"]["state"]["modules"]

    page.goto(f"{BASE}/spacetech/hub/")
    page.get_by_role("button", name="יציאה מהקבוצה").click()
    page.locator("#group-code").fill("654321")
    page.get_by_role("button", name="כניסה", exact=True).click()
    expect(page.get_by_text("קוד הקבוצה: 654321")).to_be_visible()
    page.goto(f"{BASE}/spacetech/prompt/?mode=cloud")
    expect(page).to_have_url(re.compile(r"/prompt\.html\?mode=cloud$"))
    assert page.evaluate("KEY").endswith(groups["654321"]["id"])
    page.goto(f"{BASE}/spacetech/pitch/?mode=cloud")
    expect(first_role).to_have_value("")
    assert "modules" not in groups["654321"]["state"]
    assert not groups["654321"]["state"]["media"]
    # Every ordered pair uses the same group session and the same header geometry.
    modules = ("research", "prompt", "poster", "pitch", "presentation")
    for width, height, language in ((1440, 900, "he"), (1440, 900, "ar"),
                                    (390, 740, "he"), (390, 740, "ar")):
        page.set_viewport_size({"width": width, "height": height})
        page.goto(f"{BASE}/spacetech/hub/?mode=cloud&lang={language}")
        header = page.locator(".spacetech-group-header")
        expect(page.locator('.hub-steps [data-station]')).to_have_count(10)
        assert page.locator('[data-step=research]').evaluate_all('els=>els.reduce((n,e)=>n+Number(e.dataset.questions),0)')==24
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        page.locator("[data-step=research]").first.click()
        nav = header.locator("nav a")
        expect(nav).to_have_count(5)
        labels = nav.all_text_contents()
        heights = set()
        for start in range(len(modules)):
            for target in range(len(modules)):
                if start == target:
                    continue
                nav.nth(start).click()
                expect(nav.nth(start)).to_have_attribute("aria-current", "page")
                nav.nth(target).click()
                expect(nav.nth(target)).to_have_attribute("aria-current", "page")
                expect(header).to_have_attribute("lang", language)
                assert nav.all_text_contents() == labels
                expect(page.locator("#group-code")).to_have_count(0)
                assert header.evaluate("(el) => el.getBoundingClientRect().right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1"), (width, language, modules[target])
                expect(header).to_have_css("background-color", "rgb(9, 25, 46)")
                heights.add(header.bounding_box()["height"])
        assert len(heights) == 1, (width, language, heights)
        page.emulate_media(media="print")
        expect(header).to_be_hidden()
        page.emulate_media(media="screen")
    assert not central_rpc
    print("PASS shared SpaceTech code, five routes, save/reload, and two-group isolation")
