"""Compare the released SpaceTech editor and wizard with the central routes."""
import json
import os
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw
from playwright.sync_api import expect, sync_playwright

SOURCE = os.getenv("SPACETECH_SOURCE_URL", "http://127.0.0.1:8000")
CENTRAL = os.getenv("SPACETECH_CENTRAL_URL", "http://127.0.0.1:8091/poster-prompt-pitch/app")
OUT = Path("test-results/spacetech-comparison")
OUT.mkdir(parents=True, exist_ok=True)


def capture(browser, area, language, width, side):
    page = browser.new_page(viewport={"width": width, "height": 1150})
    page.route("**/*.supabase.co/**", lambda route: route.abort())
    routes = {
        "source": {"poster": f"{SOURCE}/poster.html", "prompt": f"{SOURCE}/prompt.html"},
        "central": {"poster": f"{CENTRAL}/spacetech/", "prompt": f"{CENTRAL}/spacetech/prompt/"},
    }
    page.goto(routes[side][area])
    if area == "poster":
        if side == "central" and width != 390:
            # The editor workspace shows the poster scaled inside its own scrolling pane. This test measures
            # the artwork itself, so before the editor opens (so nothing is ever laid out or rasterized scaled) the central page is put back into the
            # original screen flow: natural 794×1123 poster, same offsets as the released editor (screen-only
            # styling; print and PDF rendering are untouched and covered by the print suites).
            page.add_style_tag(content=(
                "html body #wrap{position:static!important;overflow:visible!important;display:flex!important;"
                "justify-content:center!important;margin:52px 0 0!important;padding:26px 344px 24px 24px!important;"
                "min-height:calc(100vh - 52px)!important;height:auto!important}"
                "html body{height:auto!important;overflow:visible!important}"
                "html body #poster{transform:none!important;margin:0 auto!important}"))
        page.evaluate("posterEditor.open()")
        if language == "ar":
            page.locator("#poster-editor-language").click()
        page.evaluate("""() => {
            G('solution-type').value = 'physical';
            updateSolutionTypeHeading();
        }""")
        # Compare the same historical artwork; new background choices are covered separately.
        if side == "central":
            assert page.evaluate("async () => await selectPosterBackground('bg1', false)")
        await_assets = """async () => {
            await document.fonts.ready;
            await Promise.all([...document.images].filter(i => i.src).map(i => i.decode()));
            fitPreview();
        }"""
        page.evaluate(await_assets)
        # Fixed controls (including the mobile overlay panel) must not obscure the artwork.
        # Keep the editor layout/zoom unchanged so the comparison measures the same poster geometry.
        page.add_style_tag(content="#poster-background-gallery button::after{display:none!important}#toolbar,.spacetech-group-header,#sp,#sp *,#design-typography-mount,#design-glow-mount{visibility:hidden!important}")
        element = page.locator("#poster")
        if width == 390:
            expect(element).to_be_visible()
            expect(page.locator("#poster-project")).to_be_editable()
            assert page.evaluate("async () => await backgroundReady"), (side, language, "background unavailable")
        element.scroll_into_view_if_needed()
        assert element.evaluate("""poster => {
            const r = poster.getBoundingClientRect();
            const x = (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2;
            const y = (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2;
            return poster.contains(document.elementFromPoint(x, y));
        }"""), (side, language, width, "poster obscured by an overlay")
    else:
        if language == "ar":
            page.locator("#lang").click()
        expect(page.locator("#panel")).to_be_visible()
        page.evaluate("document.fonts.ready")
        element = page.locator("body")

    rects = None
    if area == "poster" and width != 390:
        rects = page.evaluate("""() => {
            const p = G('poster'), pr = p.getBoundingClientRect();
            const scale = pr.width / p.offsetWidth;
            const measure = id => {
                const el = G(id);
                if (!el) return null;
                const r = el.getBoundingClientRect();
                return {
                    left: (r.left - pr.left) / scale,
                    top: (r.top - pr.top) / scale,
                    right: (r.right - pr.left) / scale,
                    bottom: (r.bottom - pr.top) / scale,
                };
            };
            return {
                title: measure('poster-project'),
                desc: measure('short-desc-box'),
                descCounter: measure('desc-counter'),
                bar: measure('p-bar'),
                names: measure('p-names'),
                logo: measure('logo-box'),
                schoolLogo: measure('school-logo-box'),
                problem: measure('c-problem'),
                solution: measure('c-solution'),
                slogan: measure('c-slogan'),
            };
        }""")
    language_toggle = page.locator("#poster-editor-language" if area == "poster" else "#lang")
    expect(language_toggle).to_have_text("עברית" if language == "ar" else "العربية")
    filename = OUT / f"{area}-{language}-{width}-{side}.png"
    element.screenshot(path=str(filename), animations="disabled")
    if area == "prompt":
        page.evaluate("() => { window.openedProviders = []; window.open = () => ({set opener(value) {}, location: {set href(value) {openedProviders.push(value)}}}); }")
        for kind, ratio in (("physical", "1:1"), ("smart", "1:1"), ("app", "9:16"), ("web", "16:9"), ("digital", "16:9")):
            page.evaluate("() => {state.step = 0; state.values = {}; state.kind = ''; render();}")
            page.locator('input[data-group="domain"]').first.click()
            page.locator(f'input[data-kind="{kind}"]').click()
            page.locator("#name").fill("מערכת בדיקה" if language == "he" else "نظام تجريبي")
            page.locator("#purpose").fill("בדיקת רעיון" if language == "he" else "فحص الفكرة")
            page.locator("#next").click()
            page.locator("#appearance").fill("תצוגה פשוטה" if language == "he" else "عرض مبسّط")
            page.locator("#next").click()
            output = page.evaluate("state.outputs[0].body")
            assert f"({ratio} aspect ratio each)" in output
            assert page.locator("[data-provider]").count() == 3
        page.locator("[data-copy]").click()
        expect(page.locator("[data-copy]")).to_contain_text("✓")
        for provider in ("chatgpt", "gemini", "copilot"):
            page.locator(f"[data-provider={provider}]").click()
        assert [url.split("/")[2] for url in page.evaluate("openedProviders")] == [
            "chatgpt.com", "gemini.google.com", "copilot.microsoft.com"
        ]
    page.close()
    return filename, rects


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.getenv("CHROMIUM_PATH") or None,
        args=["--disable-gpu", "--disable-lcd-text", "--hide-scrollbars"],
    )
    results = []
    for area in ("poster", "prompt"):
        for language in ("he", "ar"):
            for width in (1400, 390):
                source, source_rects = capture(browser, area, language, width, "source")
                central, central_rects = capture(browser, area, language, width, "central")
                mobile_poster = area == "poster" and width == 390
                desktop_poster = area == "poster" and not mobile_poster
                with Image.open(source) as original, Image.open(central) as result:
                    # Desktop artwork outside the approved 19px title/description lift and
                    # the prompt wizard remain pixel-exact. Mobile poster rendering may differ;
                    # preserve its proportions and retain the screenshots as evidence.
                    if mobile_poster:
                        assert 0 < result.width <= width and result.height > 0, (language, result.size)
                        assert abs(result.width / result.height - 794 / 1123) < .015, (language, result.size)
                    else:
                        assert original.size == result.size, (area, language, width, original.size, result.size)
                    changed = max_delta = changed_outside = None
                    if original.size == result.size:
                        difference = ImageChops.difference(original.convert("RGB"), result.convert("RGB"))
                        histogram = difference.getcolors(original.width * original.height)
                        changed = sum(count for count, color in histogram if color != (0, 0, 0))
                        max_delta = max(channel_max for _, channel_max in difference.getextrema())
                        if desktop_poster:
                            assert source_rects and central_rects, (language, width)
                            for key in ("title", "desc", "descCounter"):
                                lift = source_rects[key]["top"] - central_rects[key]["top"]
                                assert abs(lift - 19) < 1, (language, key, lift, source_rects[key], central_rects[key])
                            for key in ("bar", "names", "logo", "schoolLogo", "problem", "solution", "slogan"):
                                assert abs(source_rects[key]["top"] - central_rects[key]["top"]) < 0.5, (language, key, source_rects[key], central_rects[key])
                                assert abs(source_rects[key]["left"] - central_rects[key]["left"]) < 0.5, (language, key, source_rects[key], central_rects[key])
                            # Mask only the approved title + description union band and #desc-counter
                            # (with 2px AA margin); every pixel outside them must remain pixel-exact.
                            band = (
                                max(0, int(min(source_rects["title"]["left"], central_rects["title"]["left"], source_rects["desc"]["left"], central_rects["desc"]["left"])) - 2),
                                max(0, int(min(source_rects["title"]["top"], central_rects["title"]["top"])) - 2),
                                min(original.width, int(max(source_rects["title"]["right"], central_rects["title"]["right"], source_rects["desc"]["right"], central_rects["desc"]["right"])) + 3),
                                min(original.height, int(max(source_rects["desc"]["bottom"], central_rects["desc"]["bottom"])) + 3),
                            )
                            counter_band = (
                                max(0, int(min(source_rects["descCounter"]["left"], central_rects["descCounter"]["left"])) - 2),
                                max(0, int(min(source_rects["descCounter"]["top"], central_rects["descCounter"]["top"])) - 2),
                                min(original.width, int(max(source_rects["descCounter"]["right"], central_rects["descCounter"]["right"])) + 3),
                                min(original.height, int(max(source_rects["descCounter"]["bottom"], central_rects["descCounter"]["bottom"])) + 3),
                            )
                            assert changed > 0, (area, language, width, "expected raised title/description diff")
                            outside = difference.copy()
                            draw = ImageDraw.Draw(outside)
                            draw.rectangle(band, fill=(0, 0, 0))
                            draw.rectangle(counter_band, fill=(0, 0, 0))
                            out_hist = outside.getcolors(original.width * original.height)
                            changed_outside = sum(count for count, color in out_hist if color != (0, 0, 0))
                            assert changed_outside == 0, (area, language, width, changed_outside, outside.getbbox(), band, counter_band)
                        elif not mobile_poster:
                            assert changed == 0, (area, language, width, changed, difference.getbbox())
                    source_size, central_size = original.size, result.size
                results.append({"interface": area, "language": language, "width": width,
                                "comparison": "mobile-functional" if mobile_poster else ("pixel-exact-outside-raised-header" if desktop_poster else "pixel-exact"),
                                "sourceSize": source_size, "centralSize": central_size,
                                "differentPixels": changed, "differentPixelsOutsideHeader": changed_outside,
                                "maxChannelDelta": max_delta})
    (OUT / "comparison.json").write_text(json.dumps(results, indent=2) + "\n")
    print(f"PASS {len(results)} Chromium checks (4 pixel-exact prompt, 2 desktop poster exact outside 19px title/desc lift, 2 mobile poster render checks)")
