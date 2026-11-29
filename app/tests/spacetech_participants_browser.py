"""Verify the participant panel and its existing poster draft fields in Chromium."""
import os
import re

from playwright.sync_api import expect, sync_playwright


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    page = browser.new_page()
    page.route("**/*.supabase.co/**", lambda route: route.abort())
    page.goto(os.getenv("POSTER_TEST_URL", "http://127.0.0.1:8001/poster-prompt-pitch/app/spacetech/"))
    page.evaluate("""() => posterEditor.open({id:'test', draft:{
        values:{'poster-school':'בית ספר לדוגמה','poster-class':'ה1'},
        participants:['נועה','יוסף']
    }})""")
    page.locator('[data-tab="students"]').click()

    tab = page.locator("#tab-students")
    for language, headings in (
        ("he", ["פרטי הקבוצה", "משתתפים"]),
        ("ar", ["تفاصيل المجموعة", "المشاركون"]),
    ):
        if language == "ar":
            page.locator("#poster-editor-language").click()
        assert tab.locator("section > .st").all_text_contents() == headings
        assert tab.locator("input, select").evaluate_all("(fields) => fields.slice(0,3).map(f=>f.id)") == [
            "panel-poster-school", "panel-poster-class", "pc-cnt"
        ]
        expect(tab.locator("#panel-poster-school")).to_have_value("בית ספר לדוגמה")
        expect(tab.locator("#panel-poster-class")).to_have_value("ה1")
        expect(tab.locator("#pcf input")).to_have_count(2)
        page.locator('[data-tab="content"]').click()
        assert page.locator("#fill-list #panel-poster-school, #fill-list #panel-poster-class").count() == 0
        labels = page.locator("#fill-list label").all_text_contents()
        numbers = [int(match[1]) for label in labels if (match := re.match(r"^(\d+)", label))]
        assert list(dict.fromkeys(numbers)) == list(range(1, 16))
        page.locator('[data-tab="students"]').click()

    tab.get_by_label("اسم المدرسة", exact=True).fill("مدرسة تجريبية")
    tab.get_by_label("الصف", exact=True).fill("الصف الخامس")
    tab.get_by_label("عدد المشاركين", exact=True).select_option("3")
    tab.locator("#pcf input").nth(2).fill("ليلى")
    expect(page.locator("#poster-school")).to_have_value("مدرسة تجريبية")
    expect(page.locator("#poster-class")).to_have_value("الصف الخامس")
    expect(page.locator("#poster-students")).to_have_value("נועה, יוסף, ليلى")
    draft = page.evaluate("collectDraft()")
    assert draft["values"]["poster-school"] == "مدرسة تجريبية"
    assert draft["values"]["poster-class"] == "الصف الخامس"
    assert draft["participants"] == ["נועה", "יוסף", "ليلى"]
    print("PASS: bilingual participant panel, continuous numbering, draft hydration and live poster updates")
