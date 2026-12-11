"""Design upgrade acceptance across all enabled poster editors, using synthetic groups only."""
import copy
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("SPACETECH_CENTRAL_URL", "http://127.0.0.1:8001/poster-prompt-pitch/app")
PROGRAMS = ["spacetech", "premium", "biomimicry-elementary", "biomimicry-middle", "rokhim-olam", "artificial-intelligence", "applied-ai"]
CODE = "912345"
APP = Path(__file__).resolve().parents[1]


def make_group(title, language, design):
    return {"id": "00000000-0000-4000-8000-000000000091", "code": CODE, "revision": 1,
            "state": {"values": {"poster-project": title}, "language": language, "design": design, "media": {}}}


def install(context, program, group):
    sessions = set()

    def rpc(route):
        request = route.request.post_data_json
        action, params = request["p_action"], request["p"]
        if action == "resume" and params.get("code") == group["code"]:
            sessions.add(params["session"])
        elif params.get("session") not in sessions or params.get("id") != group["id"]:
            route.fulfill(json={"error": "denied"})
            return
        if action == "save":
            if params["revision"] != group["revision"]:
                route.fulfill(json={"error": "conflict"})
                return
            group["state"] = copy.deepcopy(params["state"])
            group["revision"] += 1
        route.fulfill(json={**group, "recoveryKey": "12" * 32})

    context.route("**/rest/v1/rpc/spacetech_poster" if program == "spacetech" else "**/rest/v1/rpc/central_poster", rpc)
    context.route("**/rest/v1/rpc/spacetech_poster_recovery", lambda r: r.fulfill(json={"recoveryKey": "12" * 32}))
    context.route("**/rest/v1/rpc/central_poster_end_session", lambda r: r.fulfill(status=204))


def open_editor(browser, program, group, language="he", viewport=(1440, 900)):
    context = browser.new_context(service_workers="block", viewport={"width": viewport[0], "height": viewport[1]})
    install(context, program, group)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    poster_assets = []
    page.on("request", lambda request: poster_assets.append(request.url) if any(
        path in request.url for path in ("/assets/backgrounds/", "/assets/poster-background-uploads/", "/assets/biomimicry/")
    ) else None)
    def assert_login_has_no_poster_art():
        expect(page.locator("#group-code")).to_be_visible()
        expect(page.locator("#approved-bg-image[src]")).to_have_count(0)
        assert not poster_assets, (program, poster_assets)

    suffix = "&lang=ar" if language == "ar" else ""
    enter = "כניסה" if language == "he" else "دخول"
    if program == "spacetech":
        page.goto(f"{BASE}/spacetech/hub/?mode=cloud{suffix}")
        assert_login_has_no_poster_art()
        page.locator("#group-code").fill(CODE)
        page.get_by_role("button", name=enter, exact=True).click()
        expect(page.get_by_text(CODE)).to_be_visible()
        page.goto(f"{BASE}/spacetech/?mode=cloud{suffix}")
    else:
        page.goto(f"{BASE}/{program}/?mode=cloud{suffix}")
        assert_login_has_no_poster_art()
        page.locator("#group-code").fill(CODE)
        page.get_by_role("button", name=enter, exact=True).click()
    expect(page.locator("#poster-project")).to_be_visible(timeout=20000)
    expect(page.locator(".spacetech-group-header")).to_be_visible()
    page.wait_for_timeout(300)
    return context, page, errors


def computed(page, selector, prop):
    return page.evaluate("([s,p]) => getComputedStyle(document.querySelector(s))[p]", [selector, prop])


def glow_opacity(page, selector):
    page.wait_for_timeout(260)
    return float(page.evaluate("s => getComputedStyle(document.querySelector(s), '::before').opacity", selector))


def check_header(page, program, viewport):
    metrics = page.evaluate("""() => {
        const box = selector => document.querySelector(selector)?.getBoundingClientRect();
        const toolbar = document.querySelector('#toolbar');
        const tops = [...toolbar.querySelectorAll('.tb-acts button, .poster-cloud-toolbar button, .tb-poster-id')]
            .filter(node => node.offsetParent).map(node => Math.round(node.getBoundingClientRect().top));
        return {group: box('.spacetech-group-header').height, toolbar: box('#toolbar').height,
                rows: new Set(tops).size, overflow: toolbar.scrollWidth - toolbar.clientWidth,
                panelTop: box('#sp').top};
    }""")
    total = metrics["group"] + metrics["toolbar"]
    if viewport[0] >= 1000:
        assert total <= 104, (program, "header too tall", metrics)
    assert metrics["rows"] == 1, (program, "toolbar buttons wrap", metrics)
    assert metrics["overflow"] <= 1, (program, "toolbar overflows", metrics)
    return metrics


def design_typography_and_glow(browser, program):
    group = make_group("מיזם בדיקה", "he", {"glow": {"title": "light"}})
    context, page, errors = open_editor(browser, program, group)
    check_header(page, program, (1440, 900))
    page.locator("[data-tab=design]").first.click()
    for control in ("project-color","q-color","t-color"):
        expect(page.locator("#"+control)).to_be_visible()
    desc = page.locator("#description-color")
    slogan = page.locator("#slogan-color")
    has_desc = page.locator("#short-desc-box").is_visible()
    assert has_desc == (program != "rokhim-olam")
    assert desc.is_visible() == has_desc
    assert slogan.is_visible() == (page.locator("#slogan-output").count() > 0)
    if has_desc:
        original_color = desc.input_value()
        title_color = computed(page, "#poster-project", "color")
        answer_color = computed(page, "#poster .box textarea:not([hidden]), #poster .numbered-answer", "color")
        question_color = computed(page, "#poster .bq", "color")
        desc.fill("#c12570")
        assert computed(page, "#poster-solution-description", "color") == "rgb(193, 37, 112)"
        assert computed(page, "#poster-project", "color") == title_color
        assert computed(page, "#poster .box textarea:not([hidden]), #poster .numbered-answer", "color") == answer_color
        assert computed(page, "#poster .bq", "color") == question_color
        page.locator("#description-color-reset").click()
        assert desc.input_value() == original_color
        desc.fill("#c12570")
    if program == "biomimicry-elementary":
        caption = page.locator("#organism-caption-color")
        expect(caption).to_be_visible()
        initial = caption.input_value()
        caption.fill("#3568a1")
        assert computed(page, "[data-caption-field]", "color") == "rgb(53, 104, 161)"
        page.locator("#organism-caption-color-reset").click()
        assert caption.input_value() == initial
        caption.fill("#3568a1")
    gallery_top = page.evaluate("document.querySelector('#poster-background-gallery').getBoundingClientRect().top")
    typography_top = page.evaluate("document.querySelector('#typography-section').getBoundingClientRect().top")
    assert gallery_top < typography_top, "gallery must lead the design tab"

    page.locator("#typography-section .dp-head").click()
    expect(page.locator("#typography-section .dp-head-title")).to_have_text("עיצוב הטקסט")
    cards = page.locator("#typography-section .dp-font-card")
    assert cards.locator(".dp-font-name").all_inner_texts() == [f"סגנון {i}" for i in range(1,8)]
    ids = [cards.nth(i).get_attribute("data-font") for i in range(cards.count())]
    assert set(ids) == {"heebo", "alef", "arimo", "rubik", "ibm-plex-sans-hebrew", "gveret-levin", "playpen-sans-hebrew"}, ids
    assert page.locator("#typography-section .dp-grid").count() == 1
    assert not any(label in ["פונטים מודפסים", "פונטים בכתב יד"] for label in page.locator("#typography-section .dp-group-title").all_inner_texts())
    page.locator("#typography-section [data-font=rubik]").click()
    expect(page.locator("#typography-section [data-font=rubik]")).to_have_attribute("aria-pressed", "true")
    page.wait_for_function("document.fonts.check(\"400 16px 'Rubik'\")")
    assert "Rubik" in computed(page, "#poster-project", "fontFamily")
    expect(page.locator("#typography-section .dp-weight")).to_have_count(0)
    page.locator("#typography-section [data-target=title]").click()
    weights = [chip.get_attribute("data-weight") for chip in page.locator("#typography-section .dp-weight").all()]
    assert weights == ["700", "800"], weights
    assert page.locator("#typography-section .dp-weight").all_inner_texts() == ["מודגש", "מודגש מאוד"]
    page.locator("#typography-section [data-weight=\'800\']").click()
    assert computed(page, "#poster-project", "fontWeight") == "800"
    page.locator("#typography-section [data-weight='700']").click()
    assert computed(page, "#poster-project", "fontWeight") == "700"

    page.locator("#typography-section [data-target=questions]").click()
    page.locator("#typography-section [data-font=playpen-sans-hebrew]").click()
    expect(page.locator("#typography-section .dp-weight")).to_have_count(2)
    page.locator("#typography-section [data-weight=\'800\']").click()
    assert computed(page, ".bq", "fontWeight") == "800"
    page.wait_for_function("document.fonts.check(\"400 16px 'Playpen Sans Hebrew'\")")
    assert "Playpen Sans Hebrew" in computed(page, ".bq", "fontFamily")
    assert "Rubik" in computed(page, "#poster-project", "fontFamily")
    assert "Rubik" in computed(page, "#poster textarea", "fontFamily")

    # Answer-specific overrides must beat course CSS and the whole-poster font.
    page.locator("#typography-section [data-target=answers]").click()
    page.locator("#typography-section [data-font=alef]").click()
    expect(page.locator("#typography-section .dp-weight")).to_have_count(0)
    page.wait_for_function("document.fonts.check(\"400 16px 'Alef'\")")
    answers = page.locator("#poster .box textarea:not([hidden]), #poster .numbered-answer span")
    assert answers.count() > 0
    for answer in answers.all():
        assert "Alef" in answer.evaluate("(el)=>getComputedStyle(el).fontFamily"), program
        assert answer.evaluate("(el)=>getComputedStyle(el).fontWeight") == ("700" if program == "biomimicry-elementary" and answer.get_attribute("id") == "question" else "400"), program
    assert "Rubik" in computed(page, "#poster-project", "fontFamily")
    assert "Playpen Sans Hebrew" in computed(page, ".bq", "fontFamily")
    page.locator("#typography-section [data-target=poster]").click()

    # The "background behind text" section is collapsed by default; open it first.
    assert page.locator("[data-section=glow] .dp-head").get_attribute("aria-expanded") == "false"
    page.locator("[data-section=glow] .dp-head").click()
    # Legacy design values restore at full strength; the slider scales them.
    assert page.locator("#title-glow-light").get_attribute("aria-pressed") == "true"
    assert page.locator("#title-glow-intensity").input_value() == "100"
    assert glow_opacity(page, "#p-hdr") == 1
    page.locator("#title-glow-intensity").fill("40")
    assert abs(glow_opacity(page, "#p-hdr") - 0.4) < 0.02
    page.locator("#title-glow-intensity").fill("0")
    assert glow_opacity(page, "#p-hdr") == 0
    page.locator("#title-glow-intensity").fill("100")
    assert glow_opacity(page, "#p-hdr") == 1
    page.locator("#title-glow-dark").click()
    page.locator("#title-glow-intensity").fill("55")
    page.locator("#title-glow-none").click()
    assert glow_opacity(page, "#p-hdr") == 0
    # The intensity slider only exists while white or black is chosen.
    assert page.locator("#title-glow-intensity").count() == 0
    page.locator("#title-glow-dark").click()
    assert page.locator("#title-glow-intensity").input_value() == "55"
    # Title, description and logo area accept an extra level above 100; the slogan does not.
    assert page.locator("#title-glow-intensity").get_attribute("max") == "125"
    page.locator("#title-glow-intensity").fill("125")
    assert glow_opacity(page, "#p-hdr") == 1
    assert page.locator("#p-hdr").evaluate("el => getComputedStyle(el).getPropertyValue('--glow-boost')").strip() == "1"
    page.locator("#title-glow-intensity").fill("100")
    assert page.locator("#p-hdr").evaluate("el => getComputedStyle(el).getPropertyValue('--glow-boost')").strip() == "0"
    if page.locator("#slogan-glow-intensity").count():
        assert page.locator("#slogan-glow-intensity").get_attribute("max") == "100"
    page.locator("#title-glow-intensity").fill("55")
    for kind in ("desc", "slogan", "logo"):
        if page.locator(f"#{kind}-glow-light").count():
            page.locator(f"#{kind}-glow-light").click()
            page.locator(f"#{kind}-glow-intensity").fill("30")
    # Text stays opaque and sharp.
    assert computed(page, "#poster-project", "opacity") == "1"
    assert computed(page, "#poster-project", "filter") == "none"

    assert page.evaluate("window.posterEditor.flush()")
    saved = group["state"]["design"]
    if has_desc:
        assert saved["descriptionColor"] == "#c12570", program
        page.emulate_media(media="print")
        assert computed(page, "#poster-solution-description", "color") == "rgb(193, 37, 112)"
        page.emulate_media(media="screen")
    if program == "biomimicry-elementary":
        assert saved["organismCaptionColor"] == "#3568a1"
    assert saved["typography"]["poster"] == {"font": "rubik", "weight": None}, saved.get("typography")
    assert saved["typography"]["title"] == {"font":None,"weight":700}
    assert saved["typography"]["questions"] == {"font":"playpen-sans-hebrew","weight":800}
    assert saved["typography"]["answers"] == {"font":"alef","weight":None}
    assert saved["glowIntensity"]["title"] == 55 and saved["glow"]["title"] == "dark", saved
    assert glow_opacity(page, "#p-hdr") == 0.55

    # PDF paths wait for the chosen fonts before printing.
    printed = page.evaluate("""async () => {
        let called = false;
        await window.producePdf(() => { called = document.fonts.check("700 16px 'Rubik'") && document.fonts.check("800 16px 'Playpen Sans Hebrew'"); });
        return called;
    }""")
    assert printed, "fonts not ready when printing"
    context.close()

    # Reopen: typography, weights and blur come back from the saved poster.
    context, page, errors2 = open_editor(browser, program, group)
    if has_desc:
        assert page.locator("#description-color").input_value() == "#c12570"
        assert computed(page, "#poster-solution-description", "color") == "rgb(193, 37, 112)"
    if program == "biomimicry-elementary":
        assert computed(page, "[data-caption-field]", "color") == "rgb(53, 104, 161)"
    page.wait_for_function("document.fonts.check(\"700 16px 'Rubik'\")")
    assert "Rubik" in computed(page, "#poster-project", "fontFamily")
    assert computed(page, "#poster-project", "fontWeight") == "700"
    assert "Playpen Sans Hebrew" in computed(page, ".bq", "fontFamily")
    assert "Alef" in page.locator("#poster .box textarea:not([hidden]), #poster .numbered-answer span").first.evaluate("(el)=>getComputedStyle(el).fontFamily")
    assert abs(glow_opacity(page, "#p-hdr") - 0.55) < 0.02
    page.locator("[data-tab=design]").first.click()
    page.locator("#typography-section .dp-head").click()
    expect(page.locator("#typography-section [data-font=rubik]")).to_have_attribute("aria-pressed", "true")
    context.close()
    assert not errors and not errors2, (program, errors, errors2)


def arabic_fonts(browser, program):
    group = make_group("مشروع تجريبي", "ar", {})
    context, page, errors = open_editor(browser, program, group, "ar")
    check_header(page, program + " (ar)", (1440, 900))
    page.locator("[data-tab=design]").first.click()
    if program != "rokhim-olam":
        expect(page.locator("#description-color")).to_be_visible()
        expect(page.locator("#description-color-reset")).to_have_text("إعادة ضبط")
    if program == "biomimicry-elementary":
        expect(page.locator("label[for=description-color]")).to_have_text("لون وصف المنتج")
        expect(page.locator("label[for=organism-caption-color]")).to_have_text("لون اسم الكائن الحي")
    page.locator("#typography-section .dp-head").click()
    cards = page.locator("#typography-section .dp-font-card")
    expect(page.locator("#typography-section .dp-head-title")).to_have_text("تنسيق النص")
    assert cards.locator(".dp-font-name").all_inner_texts() == [f"النمط {i}" for i in range(1,4)]
    assert page.locator("#typography-section .dp-grid").count() == 1
    ids = {cards.nth(i).get_attribute("data-font") for i in range(cards.count())}
    assert ids == {"rubik", "cairo", "tajawal"}, ids
    page.locator("#typography-section [data-font=cairo]").click()
    page.wait_for_function("document.fonts.check(\"400 16px 'Cairo'\")")
    assert "Cairo" in computed(page, "#poster-project", "fontFamily")
    page.locator("#typography-section [data-target=answers]").click()
    page.locator("#typography-section [data-font=tajawal]").click()
    expect(page.locator("#typography-section .dp-weight")).to_have_count(0)
    page.wait_for_function("document.fonts.check(\"400 16px 'Tajawal'\")")
    for answer in page.locator("#poster .box textarea:not([hidden]), #poster .numbered-answer span").all():
        assert "Tajawal" in answer.evaluate("(el)=>getComputedStyle(el).fontFamily")
        assert answer.evaluate("(el)=>getComputedStyle(el).fontWeight") == ("700" if program == "biomimicry-elementary" and answer.get_attribute("id") == "question" else "400")
    assert "Cairo" in computed(page, "#poster-project", "fontFamily")
    tools = page.locator("#toolbar .tb-tool .tb-label").all_inner_texts()
    assert tools == ["تحرير", "تصميم", "إرسال", "PDF"], tools
    context.close()
    assert not errors, (program, errors)


def backgrounds(browser, program):
    """Each course shows exactly its non-retired gallery; every choice swaps instantly, is saved and restored."""
    profile = json.loads((APP / "programs" / f"{program}.json").read_text())
    expected = [b["id"] for b in profile["backgrounds"] if not b["retired"]]
    group = make_group("מיזם בדיקה", "he", {})
    context, page, errors = open_editor(browser, program, group)
    page.locator("[data-tab=design]").first.click()
    buttons = page.locator("#poster-background-gallery button[data-background-id]")
    ids = [buttons.nth(i).get_attribute("data-background-id") for i in range(buttons.count())]
    assert ids == expected, (program, ids, expected)
    if program == "spacetech":
        assert ids == [f"shared-bg{n}" for n in range(1, 15)]
    if program == "rokhim-olam":
        assert ids == ["shared-bg41", "shared-bg42"]
    assert len(set(ids)) == len(ids)
    def chrome_backgrounds():
        return page.evaluate("""() => [document.documentElement, document.body, document.querySelector('#toolbar')]
            .flatMap(node => ['', '::before', '::after'].map(pseudo => {
                const style = getComputedStyle(node, pseudo || null);
                return [style.backgroundColor, style.backgroundImage];
            }))""")

    chrome = chrome_backgrounds()
    for bid in ids:
        page.locator(f"#poster-background-gallery [data-background-id='{bid}']").click()
        assert page.evaluate("async () => await backgroundReady") is not False
        expect(page.locator(f"#poster-background-gallery [data-background-id='{bid}']")).to_have_attribute("aria-pressed", "true")
        assert page.locator("#poster-background-gallery [aria-pressed=true]").count() == 1
        assert chrome_backgrounds() == chrome, (program, bid)
        entry = page.evaluate("id => { const e = approvedBackgrounds.find(x => x.id === id); return {image: e.image, thumb: e.thumb}; }", bid)
        assert page.locator("#approved-bg-image").get_attribute("src").endswith(entry["image"].lstrip("./")), (program, bid)
        assert page.evaluate("async () => { const i = document.getElementById('approved-bg-image'); await i.decode(); return i.naturalWidth > 0; }")
    last = ids[-1]
    deadline = 0
    while group["state"].get("design", {}).get("bgId") != last and deadline < 40:
        page.wait_for_timeout(250)
        deadline += 1
    assert group["state"]["design"]["bgId"] == last, (program, group["state"].get("design"))
    assert not errors, (program, errors)
    context.close()
    context, page, errors = open_editor(browser, program, group)
    page.locator("[data-tab=design]").first.click()
    expect(page.locator(f"#poster-background-gallery [data-background-id='{last}']")).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("async () => await backgroundReady") is not False
    assert not errors, (program, errors)
    context.close()


def historical_background(browser, program):
    """A saved retired background must remain intact and selectable only as the saved choice."""
    if program not in ("spacetech", "rokhim-olam"):
        return
    profile = json.loads((APP / "programs" / f"{program}.json").read_text())
    old = next(b for b in profile["backgrounds"] if b["id"] == ("bg1" if program == "spacetech" else "molecule"))
    saved_version = old["legacyVersion"]
    group = make_group("מיזם בדיקה", "he", {"bgId": old["id"], "bgVersion": saved_version})
    context, page, errors = open_editor(browser, program, group)
    page.locator("[data-tab=design]").first.click()
    saved = page.locator(f"#poster-background-gallery [data-saved-background-id='{old['id']}']")
    expect(saved).to_be_visible()
    expect(saved).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("async () => await backgroundReady")
    assert page.evaluate("selectedBackgroundVersion") == saved_version
    assert page.locator(f"#poster-background-gallery [data-background-id='{old['id']}']").count() == 0
    page.locator("#poster-background-gallery button[data-background-id]").first.click()
    expect(saved).to_be_hidden()
    assert page.evaluate("async () => await backgroundReady")
    assert not errors, (program, errors)
    context.close()


def narrow_viewports(browser, program):
    group = make_group("מיזם בדיקה", "he", {})
    for width, height in ((768, 1024), (390, 844)):
        context, page, errors = open_editor(browser, program, group, viewport=(width, height))
        metrics = check_header(page, f"{program}@{width}", (width, height))
        assert metrics["panelTop"] < 190, (program, width, metrics)
        context.close()
        assert not errors, (program, width, errors)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    registry = json.loads((APP / "programs" / "registry.json").read_text())
    assert set(PROGRAMS) == {program for program, entry in registry.items() if entry.get("publicEntry")}, "Every public poster editor must be covered"
    # Portzot Derech currently has no public poster editor. Do not enable it
    # as a side effect of a shared typography/session release.
    assert registry["portzot-derech"]["publicEntry"] is False
    assert not registry["portzot-derech"].get("centralCloudEnabled")
    selected = sys.argv[1:] or PROGRAMS
    for program in selected:
        design_typography_and_glow(browser, program)
        arabic_fonts(browser, program)
        backgrounds(browser, program)
        historical_background(browser, program)
        narrow_viewports(browser, program)
        print("PASS", program)
    browser.close()
