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
    course_ui_assets = []
    def track_asset(request):
        url = request.url
        if program in ("artificial-intelligence", "applied-ai") and url.endswith("/assets/backgrounds/artificial-intelligence-bg.webp"):
            course_ui_assets.append(url)
            return
        if any(path in url for path in ("/assets/backgrounds/", "/assets/poster-background-uploads/", "/assets/biomimicry/")):
            poster_assets.append(url)
    page.on("request", track_asset)
    def assert_login_has_no_poster_art():
        expect(page.locator("#group-code")).to_be_visible()
        expect(page.locator("#approved-bg-image[src]")).to_have_count(0)
        assert not poster_assets, (program, poster_assets)
        if program in ("artificial-intelligence", "applied-ai"):
            assert "artificial-intelligence-bg.webp" in computed(page, "body", "backgroundImage"), program
            assert any(url.endswith("/assets/backgrounds/artificial-intelligence-bg.webp") for url in course_ui_assets), (program, course_ui_assets)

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
    group["state"]["values"]["slogan"] = "משפט סיום לדוגמה"
    context, page, errors = open_editor(browser, program, group)
    check_header(page, program, (1440, 900))
    page.locator("[data-tab=design]").first.click()
    if program in ("artificial-intelligence", "applied-ai"):
        name = page.locator("#c-tools .ai-tool-card .ai-tool-name").first
        usage = page.locator("#c-tools .ai-tool-card .ai-tool-usage").first
        assert name.count() == 1 and usage.count() == 1
        assert int(name.evaluate("(el)=>getComputedStyle(el).fontWeight")) >= 900
        assert int(float(name.evaluate("(el)=>parseFloat(getComputedStyle(el).fontSize)"))) >= 16
        assert computed(page, "#c-tools .ai-tool-card .ai-tool-name", "backgroundColor") == "rgb(35, 79, 145)"
        assert computed(page, "#c-tools .ai-tool-card .ai-tool-name", "color") == "rgb(255, 255, 255)"
        assert int(float(usage.evaluate("(el)=>parseFloat(getComputedStyle(el).fontSize)"))) <= 11
        # Simulate a legacy dark slogan state and run the same cleanup path used on draft restore.
        slogan_cleanup = page.evaluate("""() => {
            const node = document.querySelector('#slogan-output');
            node.classList.add('glow-dark', 'glow-light', 'glow-empty');
            node.dataset.glowMode = 'dark';
            node.style.setProperty('--glow-strength', '1');
            applyAllGlow();
            const text = node.firstElementChild;
            const before = getComputedStyle(node, '::before');
            const style = getComputedStyle(node);
            const textStyle = getComputedStyle(text);
            return {
                classes: node.className, mode: node.dataset.glowMode,
                beforeContent: before.content, beforeOpacity: before.opacity,
                background: style.backgroundColor, boxShadow: style.boxShadow,
                filter: style.filter, textShadow: textStyle.textShadow,
                textBackground: textStyle.backgroundColor
            };
        }""")
        assert not any(mode in slogan_cleanup["classes"].split() for mode in ("glow-dark", "glow-light", "glow-empty")), slogan_cleanup
        assert slogan_cleanup["mode"] == "none" and slogan_cleanup["beforeContent"] == "none", slogan_cleanup
        assert float(slogan_cleanup["beforeOpacity"]) == 0, slogan_cleanup
        assert slogan_cleanup["background"] == "rgba(0, 0, 0, 0)", slogan_cleanup
        assert slogan_cleanup["boxShadow"] == "none" and slogan_cleanup["filter"] == "none", slogan_cleanup
        assert slogan_cleanup["textShadow"] == "none" and slogan_cleanup["textBackground"] == "rgba(0, 0, 0, 0)", slogan_cleanup
        expect(page.locator("#ai-tool-bg-control")).to_be_visible()
        page.locator("#ai-tool-bg-color").evaluate("(el)=>{el.value='#d4e5f6';el.dispatchEvent(new Event('input',{bubbles:true}));}")
        assert computed(page, "#c-tools .ai-tool-card", "backgroundColor") == "rgb(212, 229, 246)"
        page.evaluate("() => window.posterEditor.flush()")
        assert group["state"]["design"]["aiToolCardBg"] == "#d4e5f6", program
        page.reload()
        expect(page.locator("#ai-tool-bg-color")).to_have_value("#d4e5f6", timeout=20000)
        page.locator("[data-tab=design]").first.click()
        expect(page.locator("#ai-tool-bg-control")).to_be_visible()
        assert computed(page, "#c-tools .ai-tool-card", "backgroundColor") == "rgb(212, 229, 246)"
    for control in ("project-color","q-color","t-color"):
        expect(page.locator("#"+control)).to_be_visible()
    desc = page.locator("#description-color")
    slogan = page.locator("#slogan-color")
    # Title and description move together, without shifting identity or body elements.
    for medium in ("screen", "print"):
        page.emulate_media(media=medium)
        geometry = page.evaluate("""() => {
            const title = document.querySelector('#poster-project');
            const desc = document.querySelector('#short-desc-box');
            const bar = document.querySelector('#p-bar');
            const poster = document.querySelector('#poster');
            const scale = poster.getBoundingClientRect().width / poster.offsetWidth;
            const y = el => (el.getBoundingClientRect().top - poster.getBoundingClientRect().top) / scale;
            return {titleTop:y(title), gap:y(desc)-y(title)-title.offsetHeight,
                    barGap:y(bar)-y(desc)-desc.offsetHeight,
                    compactTop:parseFloat(title.style.top), compact: getComputedStyle(title).position === 'relative',
                    descVisible: getComputedStyle(desc).display !== 'none' && !desc.hidden,
                    descShift: new DOMMatrix(getComputedStyle(desc).transform).m42};
        }""")
        assert geometry["titleTop"] >= 0, (program, medium, geometry)
        if geometry["compact"]:
            assert geometry["compactTop"] == -19, (program, medium, geometry)
            if geometry["descVisible"]:
                assert geometry["descShift"] == -19, (program, medium, geometry)
        else:
            assert abs(geometry["gap"] - 4) < 2, (program, medium, geometry)
            assert 18 <= geometry["barGap"] <= 39, (program, medium, geometry)
    page.emulate_media(media="screen")
    has_desc = page.locator("#short-desc-box").is_visible()
    assert has_desc == (program != "rokhim-olam")
    assert desc.is_visible() == has_desc
    assert slogan.is_visible() == (page.locator("#slogan-output").count() > 0)
    expect(page.locator(".text-color-reset")).to_have_count(0)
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
        expect(page.locator("#description-color-reset")).to_have_count(0)
        desc.fill(original_color)
        assert desc.input_value() == original_color
        desc.fill("#c12570")
    if program == "biomimicry-elementary":
        caption = page.locator("#organism-caption-color")
        expect(caption).to_be_visible()
        initial = caption.input_value()
        caption.fill("#3568a1")
        assert computed(page, "[data-caption-field]", "color") == "rgb(53, 104, 161)"
        expect(page.locator("#organism-caption-color-reset")).to_have_count(0)
        caption.fill(initial)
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
        is_ai = program in ("artificial-intelligence", "applied-ai")
        expected_weight = "900" if is_ai and answer.evaluate("(el)=>el.classList.contains('ai-tool-name')") else "500" if is_ai and answer.evaluate("(el)=>el.classList.contains('ai-tool-usage')") else "700" if program == "biomimicry-elementary" and answer.get_attribute("id") == "question" else "400"
        assert answer.evaluate("(el)=>getComputedStyle(el).fontWeight") == expected_weight, (program, expected_weight, answer.get_attribute("class"))
    if program in ("artificial-intelligence", "applied-ai"):
        assert computed(page, "#c-tools .ai-tool-card .ai-tool-name", "fontWeight") == "900"
        assert computed(page, "#c-tools .ai-tool-card .ai-tool-name", "fontSize") == "16px"
    assert "Rubik" in computed(page, "#poster-project", "fontFamily")
    assert "Playpen Sans Hebrew" in computed(page, ".bq", "fontFamily")
    page.locator("#typography-section [data-target=poster]").click()
    # The "background behind text" section is collapsed by default; open it first.
    assert page.locator("[data-section=glow] .dp-head").get_attribute("aria-expanded") == "false"
    page.locator("[data-section=glow] .dp-head").click()
    # AI slogans are deliberately text-only: no glow control and no backing pseudo-element.
    if program in ("artificial-intelligence", "applied-ai"):
        assert page.locator("#slogan-glow-none").count() == 0
        assert page.locator("#slogan-output").get_attribute("data-glow-mode") == "none"
        assert "glow-dark" not in (page.locator("#slogan-output").get_attribute("class") or "")
        assert "glow-light" not in (page.locator("#slogan-output").get_attribute("class") or "")
        expect(page.locator("#slogan-output > span")).to_have_text("משפט סיום לדוגמה")
        slogan_style = page.evaluate("""() => {
            const style = getComputedStyle(document.querySelector('#slogan-output'), '::before');
            return {content: style.content, opacity: Number(style.opacity), background: style.backgroundColor, filter: style.filter};
        }""")
        assert slogan_style["content"] == "none", (program, slogan_style)
        assert slogan_style["opacity"] == 0, (program, slogan_style)
        assert slogan_style["background"] in ("rgba(0, 0, 0, 0)", "transparent"), (program, slogan_style)
        assert slogan_style["filter"] == "none", (program, slogan_style)
    else:
        expect(page.locator("#ai-tool-bg-control")).to_be_hidden()
    if program not in ("artificial-intelligence", "applied-ai") and page.locator("#slogan-glow-none").count():
        assert page.locator("#slogan-glow-none").get_attribute("aria-pressed") == "true"
        assert float(page.evaluate("getComputedStyle(document.querySelector('#slogan-output'),'::before').opacity")) == 0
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
    def backing_alpha():
        page.wait_for_timeout(260)
        color = page.evaluate("getComputedStyle(document.querySelector('#p-hdr'), '::before').backgroundColor")
        channels = [float(part) for part in color[color.index("(") + 1:-1].split(",")]
        return channels[3] if len(channels) == 4 else 1.0
    alpha_100 = backing_alpha()
    page.locator("#title-glow-intensity").fill("125")
    assert glow_opacity(page, "#p-hdr") == 1
    assert backing_alpha() > alpha_100 + .2, (alpha_100, backing_alpha())  # dark backing is really denser
    page.locator("#title-glow-light").click()
    assert backing_alpha() > .82, backing_alpha()  # white backing passes the previous 0.82 ceiling
    page.locator("#title-glow-dark").click()

    def pdf_brightness():
        import fitz
        page.wait_for_timeout(500)  # let the backing's opacity transition settle
        with fitz.open(stream=page.pdf(prefer_css_page_size=True, print_background=True), filetype="pdf") as doc:
            pixels = doc[0].get_pixmap(dpi=40, colorspace=fitz.csGRAY).samples
        return sum(pixels)
    # The stronger backing must reach the printed A4 PDF as well (darker for black, brighter for white).
    page.locator("#title-glow-intensity").fill("100")
    dark_100 = pdf_brightness()
    page.locator("#title-glow-intensity").fill("125")
    assert pdf_brightness() < dark_100, "125% black backing missing from the PDF"
    # White is only visible on darker artwork, so for white the print stylesheet itself is checked:
    # the printed backing must be denser at 125% than at 100% (which is what the PDF is rendered from).
    def print_alpha(mode, level):
        page.locator(f"#title-glow-{mode}").click()
        page.locator("#title-glow-intensity").fill(str(level))
        page.wait_for_timeout(500)
        page.emulate_media(media="print")
        color = page.evaluate("getComputedStyle(document.querySelector('#p-hdr'), '::before').backgroundColor")
        page.emulate_media(media="screen")
        channels = [float(part) for part in color[color.index("(") + 1:-1].split(",")]
        return channels[3] if len(channels) == 4 else 1.0
    for mode in ("light", "dark"):
        assert print_alpha(mode, 125) > print_alpha(mode, 100), f"125% {mode} backing is not denser in print"
    page.locator("#title-glow-dark").click()
    page.locator("#title-glow-intensity").fill("125")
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
    if page.locator("#slogan-glow-none").count():
        page.locator("#slogan-glow-none").click()
        assert float(page.evaluate("getComputedStyle(document.querySelector('#slogan-output'),'::before').opacity")) == 0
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
    if page.locator("#slogan-output").count():
        assert saved["glow"]["slogan"] == "none", saved["glow"]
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
    if page.locator("#slogan-output").count():
        assert float(page.evaluate("getComputedStyle(document.querySelector('#slogan-output'),'::before').opacity")) == 0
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
    expect(page.locator(".text-color-reset")).to_have_count(0)
    if program != "rokhim-olam":
        expect(page.locator("#description-color")).to_be_visible()
        expect(page.locator("#description-color-reset")).to_have_count(0)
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
        is_ai = program in ("artificial-intelligence", "applied-ai")
        expected_weight = "900" if is_ai and answer.evaluate("(el)=>el.classList.contains('ai-tool-name')") else "500" if is_ai and answer.evaluate("(el)=>el.classList.contains('ai-tool-usage')") else "700" if program == "biomimicry-elementary" and answer.get_attribute("id") == "question" else "400"
        assert answer.evaluate("(el)=>getComputedStyle(el).fontWeight") == expected_weight, (program, expected_weight, answer.get_attribute("class"))
    if program in ("artificial-intelligence", "applied-ai"):
        assert computed(page, "#c-tools .ai-tool-card .ai-tool-name", "fontWeight") == "900"
        assert computed(page, "#c-tools .ai-tool-card .ai-tool-name", "fontSize") == "16px"
        assert computed(page, "#c-tools .ai-tool-card .ai-tool-usage", "fontSize") == "11px"
    assert "Cairo" in computed(page, "#poster-project", "fontFamily")
    tools = page.locator("#toolbar .tb-tool .tb-label").all_inner_texts()
    assert tools == ["تحرير", "تصميم", "إرسال", "PDF"], tools
    context.close()
    assert not errors, (program, errors)


def backgrounds(browser, program):
    """Each course shows exactly its non-retired gallery; every choice swaps instantly, is saved and restored."""
    profile = json.loads((APP / "programs" / f"{program}.json").read_text())
    expected = [b["id"] for b in profile["backgrounds"] if not b["retired"]]
    if program in ("artificial-intelligence", "applied-ai"):
        ai_profile = json.loads((APP / "programs" / "artificial-intelligence.json").read_text())
        applied_profile = json.loads((APP / "programs" / "applied-ai.json").read_text())
        ai_ids = [b["id"] for b in ai_profile["backgrounds"] if not b["retired"]]
        applied_ids = [b["id"] for b in applied_profile["backgrounds"] if not b["retired"]]
        assert ai_profile["backgrounds"] == applied_profile["backgrounds"]
        assert ai_ids == applied_ids == ["white", "shared-bg38", "shared-bg39", "shared-bg40"], (ai_ids, applied_ids)
        expected_ui_background = "assets/backgrounds/artificial-intelligence-bg.webp"
        assert ai_profile["uiBackground"] == applied_profile["uiBackground"] == expected_ui_background
        assert not any(b["id"] == "ai-course" for b in ai_profile["backgrounds"] + applied_profile["backgrounds"])
        assert (APP / expected_ui_background).is_file()
        assignments = json.loads((APP / "assets" / "poster-background-uploads" / "assignments.json").read_text())
        assert assignments["courses"]["artificial-intelligence"] == assignments["courses"]["applied-ai"] == [38, 39, 40]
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
    if program in ("artificial-intelligence", "applied-ai"):
        assert "artificial-intelligence-bg.webp" in computed(page, "body", "backgroundImage"), program
        assert page.locator("#poster-background-gallery [data-background-id='ai-course']").count() == 0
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
    """Legacy poster selections remain recoverable; AI course artwork migrates to the UI chrome."""
    if program in ("artificial-intelligence", "applied-ai"):
        profile = json.loads((APP / "programs" / f"{program}.json").read_text())
        assert not any(b["id"] == "ai-course" for b in profile["backgrounds"])
        group = make_group("מיזם בדיקה", "he", {"bgId": "ai-course", "bgVersion": "v1"})
        context, page, errors = open_editor(browser, program, group)
        page.locator("[data-tab=design]").first.click()
        assert page.locator("#poster-background-gallery [data-background-id='ai-course']").count() == 0
        assert page.locator("#poster-background-gallery [data-saved-background-id='ai-course']").count() == 0
        assert page.evaluate("selectedBackgroundId") == "white"
        assert page.locator("#approved-bg-image").get_attribute("src").endswith("assets/biomimicry/white-v1.svg")
        assert "artificial-intelligence-bg.webp" in computed(page, "body", "backgroundImage")
        assert page.evaluate("async () => await backgroundReady")
        assert not errors, (program, errors)
        context.close()
        return
    if program not in ("spacetech", "rokhim-olam"):
        return
    profile = json.loads((APP / "programs" / f"{program}.json").read_text())
    old_id = {"spacetech": "bg1", "rokhim-olam": "molecule"}[program]
    old = next(b for b in profile["backgrounds"] if b["id"] == old_id)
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


def workspace_layout_and_controls(browser, program):
    """Shared editor workspace: pane sizes, independent scrolling, fill/design density, toolbar actions,
    the unchanged content-clear guard and read-only behaviour. The poster itself is never resized."""
    group = make_group("מיזם בדיקה", "he", {})
    context, page, errors = open_editor(browser, program, group, viewport=(1440, 900))
    metrics = page.evaluate("""() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const poster = document.querySelector('#poster'), wrap = document.querySelector('#wrap');
        const panel = rect('#sp'), art = poster.getBoundingClientRect(), pane = wrap.getBoundingClientRect();
        return {panel: panel.width / innerWidth, poster: art.width / innerWidth,
                centred: Math.abs((art.left + art.right) / 2 - (pane.left + pane.right) / 2),
                hscroll: document.documentElement.scrollWidth - innerWidth,
                layout: [poster.offsetWidth, poster.offsetHeight], zoom: getComputedStyle(poster).zoom,
                ratio: art.width / art.height};
    }""")
    assert .42 <= metrics["panel"] <= .44, (program, metrics)
    assert .45 <= metrics["poster"] <= .47, (program, metrics)
    assert metrics["centred"] < 24 and metrics["hscroll"] <= 0, (program, metrics)
    assert metrics["layout"] == [794, 1123] and metrics["zoom"] == "1", (program, metrics)  # source size untouched
    assert abs(metrics["ratio"] - 794 / 1123) < .01, (program, metrics)
    # Product artwork fills its existing image slot, without stretching, in both media.
    for medium in ("screen", "print"):
        page.emulate_media(media=medium)
        assert computed(page, "#poster #img-main", "objectFit") == "cover", (program, medium)
        assert computed(page, "#poster #img-main", "objectPosition") == "50% 50%", (program, medium)
        assert computed(page, "#poster #logo-box img", "objectFit") == "contain", (program, medium)
    page.emulate_media(media="screen")
    # Independent scrolling: the panel and the poster pane scroll on their own, the page never does.
    page.locator("[data-tab=content]").click()
    panel_box = page.locator("#sp .spb").bounding_box()
    page.mouse.move(panel_box["x"] + panel_box["width"] / 2, panel_box["y"] + panel_box["height"] / 2)
    page.mouse.wheel(0, 400)
    page.wait_for_timeout(200)
    read = "({page: scrollY, panel: document.querySelector('#sp .spb').scrollTop, wrap: document.querySelector('#wrap').scrollTop})"
    scrolls = page.evaluate(read)
    assert scrolls["panel"] > 0 and scrolls["page"] == 0 and scrolls["wrap"] == 0, (program, scrolls)
    wrap_box = page.locator("#wrap").bounding_box()
    page.mouse.move(wrap_box["x"] + wrap_box["width"] / 2, wrap_box["y"] + wrap_box["height"] / 2)
    page.mouse.wheel(0, 300)
    page.wait_for_timeout(200)
    after = page.evaluate(read)
    assert after["wrap"] > 0 and after["page"] == 0 and after["panel"] == scrolls["panel"], (program, scrolls, after)
    page.evaluate("document.querySelector('#sp .spb').scrollTop = 0; document.querySelector('#wrap').scrollTop = 0")
    # Fill tab: answer boxes stay wide (>=270px, two columns at most) and keep their character counters.
    fill = page.evaluate("""() => ({
        widths: [...document.querySelectorAll('#fill-list textarea')].map(el => Math.round(el.getBoundingClientRect().width)),
        counters: document.querySelectorAll('#fill-list .panel-counter').length,
        fields: document.querySelectorAll('#fill-list textarea, #fill-list input[type=text]').length})""")
    assert fill["widths"] and min(fill["widths"]) >= 270, (program, fill)
    assert fill["counters"] >= len(fill["widths"]), (program, fill)
    # Design tab: compact backgrounds, text styles 3 per row, colour settings 2 per row.
    page.locator("[data-tab=design]").first.click()
    for head in page.locator("#tab-design .dp-head").all():
        if head.get_attribute("aria-expanded") == "false":
            head.click()
    density = page.evaluate("""() => {
        const perRow = nodes => { const rows = {}; nodes.filter(n => n.offsetParent).forEach(n => { const k = Math.round(n.getBoundingClientRect().top / 4); rows[k] = (rows[k] || 0) + 1; }); return Object.values(rows); };
        const gallery = document.querySelector('#poster-background-gallery');
        return {gallery: perRow([...gallery.querySelectorAll('button')]),
                galleryColumns: getComputedStyle(gallery).gridTemplateColumns.split(' ').length,
                galleryWidths: [...gallery.querySelectorAll('button')].filter(n=>n.offsetParent).map(n=>n.getBoundingClientRect().width),
                fonts: perRow([...document.querySelectorAll('#typography-section [data-font]')]),
                colours: perRow([...document.querySelectorAll('#tab-design [data-section=colors] .fg-c')]),
                sections: [...document.querySelectorAll('#tab-design .ew-section')].map(s => s.dataset.section)};
    }""")
    assert density["galleryColumns"] >= 8, (program, density)
    assert density["gallery"][0] == min(density["galleryColumns"], len(density["galleryWidths"])), (program, density)
    assert max(density["galleryWidths"]) <= 65, (program, density)
    assert max(density["fonts"]) == 3, (program, density)
    assert density["colours"][0] == 2, (program, density)
    assert {"background", "colors", "glow", "logo"} <= set(density["sections"]), (program, density)
    # Toolbar: four identical actions, and the fill panel no longer repeats send / PDF.
    tools = page.evaluate("[...document.querySelectorAll('#toolbar .tb-tool')].map(el => { const r = el.getBoundingClientRect(); return [el.id || el.dataset.tool, Math.round(r.width), Math.round(r.height)]; })")
    assert [name for name, _, _ in tools] == ["edit", "design", "poster-submit", "poster-pdf"], (program, tools)
    assert {(width, height) for _, width, height in tools} == {(80, 32)}, (program, tools)
    assert page.locator("#poster-submit").count() == 1 and page.locator("#poster-pdf").count() == 1
    assert page.locator("#sp #poster-submit, #sp #poster-pdf").count() == 0
    assert page.locator("#poster-submit").inner_text().strip() == "שליחה"
    assert page.locator("#poster-pdf").inner_text().strip() == "PDF"
    # "Clear content" keeps its meaning: it asks first, clears only the texts and keeps design choices.
    page.locator("#border-color").evaluate("el => { el.value = '#d590de'; el.dispatchEvent(new Event('input', {bubbles: true})); }")
    clear = page.locator("button[onclick='clearPoster()']")
    assert clear.inner_text().strip() == "נקה תוכן"
    page.once("dialog", lambda dialog: (assert_equal(dialog.message, "לנקות את כל התוכן?"), dialog.dismiss()))
    clear.click()
    assert page.locator("#poster-project").input_value() == "מיזם בדיקה"
    page.once("dialog", lambda dialog: dialog.accept())
    clear.click()
    assert page.locator("#poster-project").input_value() == ""
    assert page.locator("#border-color").input_value() == "#d590de"
    # Printing: the preview scale is screen-only.
    page.emulate_media(media="print")
    assert page.evaluate("(() => { const s = getComputedStyle(document.querySelector('#poster')); return [s.zoom, s.transform]; })()") == ["1", "none"]
    page.emulate_media(media="screen")
    assert not errors, (program, errors)
    context.close()

    # Read-only viewers keep no editing, send or PDF actions in the toolbar (unchanged protection).
    context, page, errors = open_editor(browser, program, group, viewport=(1440, 900))
    page.evaluate("posterEditor.open({readOnly: true, save: async () => ({})})")
    page.wait_for_timeout(300)
    hidden = page.evaluate("[...document.querySelectorAll('#toolbar .tb-tool')].map(el => getComputedStyle(el).display)")
    assert hidden == ["none"] * 4, (program, hidden)
    context.close()


def assert_equal(actual, expected):
    assert actual == expected, (actual, expected)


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
        workspace_layout_and_controls(browser, program)
        print("PASS", program)
    browser.close()
