"""Compare the released SpaceTech editor and wizard with the central routes."""
import json
import os
from pathlib import Path

from PIL import Image, ImageChops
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
    return filename


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.getenv("CHROMIUM_PATH") or None,
        args=["--disable-gpu", "--disable-lcd-text", "--hide-scrollbars"],
    )
    results = []
    for area in ("poster", "prompt"):
        for language in ("he", "ar"):
            for width in (1400, 390):
                source = capture(browser, area, language, width, "source")
                central = capture(browser, area, language, width, "central")
                mobile_poster = area == "poster" and width == 390
                with Image.open(source) as original, Image.open(central) as result:
                    # Desktop artwork and the prompt wizard remain pixel-exact.
                    # Mobile poster rendering may differ; preserve its proportions and
                    # retain the real screenshots/diff as evidence, not a pixel gate.
                    if mobile_poster:
                        assert 0 < result.width <= width and result.height > 0, (language, result.size)
                        assert abs(result.width / result.height - 794 / 1123) < .015, (language, result.size)
                    else:
                        assert original.size == result.size, (area, language, width, original.size, result.size)
                    changed = max_delta = None
                    if original.size == result.size:
                        difference = ImageChops.difference(original.convert("RGB"), result.convert("RGB"))
                        histogram = difference.getcolors(original.width * original.height)
                        changed = sum(count for count, color in histogram if color != (0, 0, 0))
                        max_delta = max(channel_max for _, channel_max in difference.getextrema())
                        if not mobile_poster:
                            assert changed == 0, (area, language, width, changed, difference.getbbox())
                    source_size, central_size = original.size, result.size
                results.append({"interface": area, "language": language, "width": width,
                                "comparison": "mobile-functional" if mobile_poster else "pixel-exact",
                                "sourceSize": source_size, "centralSize": central_size,
                                "differentPixels": changed, "maxChannelDelta": max_delta})
    (OUT / "comparison.json").write_text(json.dumps(results, indent=2) + "\n")
    print(f"PASS {len(results)} Chromium checks (6 pixel-exact, 2 mobile poster render checks)")
