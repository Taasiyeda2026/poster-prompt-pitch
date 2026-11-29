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
        page.evaluate("posterEditor.open()")
        if language == "ar":
            page.locator("#poster-editor-language").click()
        page.evaluate("""() => {
            G('solution-type').value = 'physical';
            updateSolutionTypeHeading();
        }""")
        await_assets = """async () => {
            await document.fonts.ready;
            await Promise.all([...document.images].filter(i => i.src).map(i => i.decode()));
            fitPreview();
        }"""
        page.evaluate(await_assets)
        element = page.locator("#poster")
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
    page.close()
    return filename


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    results = []
    for area in ("poster", "prompt"):
        for language in ("he", "ar"):
            for width in (1400, 390):
                source = capture(browser, area, language, width, "source")
                central = capture(browser, area, language, width, "central")
                with Image.open(source) as original, Image.open(central) as result:
                    assert original.size == result.size, (area, language, width, original.size, result.size)
                    difference = ImageChops.difference(original.convert("RGB"), result.convert("RGB"))
                    assert difference.getbbox() is None, (area, language, width, difference.getbbox())
                results.append({"interface": area, "language": language, "width": width, "differentPixels": 0})
    (OUT / "comparison.json").write_text(json.dumps(results, indent=2) + "\n")
    print(f"PASS {len(results)} pixel-identical Chromium comparisons")
