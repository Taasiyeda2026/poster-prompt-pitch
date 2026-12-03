"""Test source-approved age-specific posters and separate site backgrounds."""
import os, copy
import fitz
from playwright.sync_api import expect,sync_playwright
BASE=os.getenv("SPACETECH_CENTRAL_URL","http://127.0.0.1:8001/poster-prompt-pitch/app")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    for level in ["elementary","middle"]:
        program="biomimicry-"+level
        group={"id":"00000000-0000-4000-8000-000000000081","code":"912345","revision":1,"state":{"values":{"poster-project":"מיזם בהשראת הטבע","organism":"שממית"},"language":"he","design":{},"media":{}}}
        sessions=set()
        def rpc(route):
            req=route.request.post_data_json
            action,p=req["p_action"],req["p"]
            assert p["program"]==program
            if action=="resume" and p.get("code")==group["code"]:
                sessions.add(p["session"])
            elif p.get("session") not in sessions or p.get("id")!=group["id"]:
                route.fulfill(json={"error":"denied"});return
            if action=="save":
                if p["revision"]!=group["revision"]:
                    route.fulfill(json={"error":"conflict"});return
                group["state"]=copy.deepcopy(p["state"]);group["revision"]+=1
            route.fulfill(json=group)
        page=browser.new_page(service_workers="block",viewport={"width":1440,"height":1000})
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.route("**/rest/v1/rpc/central_poster",rpc)
        page.route("**/rest/v1/rpc/central_poster_end_session",lambda r:r.fulfill(status=204))
        page.goto(f"{BASE}/{program}/?mode=cloud")
        expect(page.locator("#group-code")).to_be_visible(timeout=20000)
        expect(page.locator("html")).to_have_attribute("data-ui-theme",program)
        assert f"/assets/ui/{program}.webp" in page.locator("#module-shell").evaluate("(el)=>getComputedStyle(el).backgroundImage")
        page.locator("#group-code").fill("912345")
        page.get_by_role("button",name="כניסה",exact=True).click()
        expect(page.locator(".spacetech-group-header")).to_be_visible()
        expect(page.locator("#poster-project")).to_have_value("מיזם בהשראת הטבע")
        expect(page.locator("#poster .exhibition-section-heading")).to_have_count(2)
        expect(page.locator("#poster .image-box")).to_have_count(3)
        expect(page.locator("#poster .exhibition-image-caption")).to_have_count(3)
        expected=["white"]+["shared-bg"+str(n) for n in ([43,44,45,46,47,48,49] if level=="elementary" else [43,44,45,48,46,19,30,37])]
        assert page.locator("#poster-background-gallery [data-background-id]").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.backgroundId)")==expected
        expect(page.locator("[data-background-id=white]")).to_have_attribute("aria-pressed","true")
        assert f"/assets/ui/{program}.webp" in page.locator("body").evaluate("(el)=>getComputedStyle(el).backgroundImage")
        assert "white-v1.svg" in page.locator("#approved-bg-image").get_attribute("src")
        page.locator("[data-tab=content]").click()
        expect(page.locator("#panel-organism")).to_have_value("שממית")
        expect(page.locator("#panel-system")).to_have_count(1 if level=="elementary" else 0)
        if level=="middle":
            expect(page.locator("#poster-solution-description")).to_have_text("פתרון בעיה באמצעות תהליך התיכון הטכנולוגי והשראה מהטבע")
        page.locator("#panel-mechanism").fill("מבנה זעיר מאפשר אחיזה במשטח.")
        page.locator("[data-tab=students]").click()
        page.locator("#panel-poster-school").fill("בית ספר לבדיקה")
        expect(page.locator("#poster-school")).to_have_value("בית ספר לבדיקה")
        page.locator("[data-tab=design]").click()
        page.locator("[data-background-id=shared-bg43]").click()
        expect(page.locator("[data-background-id=shared-bg43]")).to_have_attribute("aria-pressed","true")
        # Save through the same guarded cloud editor used by other programs.
        page.locator("[data-tab=content]").click()
        expect(page.locator(".poster-cloud-toolbar [role=status]")).to_have_text("נשמר")
        assert group["state"]["values"]["mechanism"]=="מבנה זעיר מאפשר אחיזה במשטח."
        page.reload()
        expect(page.locator("#mechanism")).to_have_value("מבנה זעיר מאפשר אחיזה במשטח.")
        page.emulate_media(media="print")
        doc=fitz.open(stream=page.pdf(prefer_css_page_size=True,print_background=True),filetype="pdf")
        assert len(doc)==1
        assert abs(doc[0].rect.width-595.28)<3 and abs(doc[0].rect.height-841.89)<3
        page.emulate_media(media="screen")
        page.goto(f"{BASE}/{program}/?mode=cloud&lang=ar")
        expect(page.locator("#mechanism")).to_have_value("מבנה זעיר מאפשר אחיזה במשטח.")
        expect(page.locator(".exhibition-section-heading").first).to_have_text("البحث والإلهام من الطبيعة")
        assert not errors,errors
        page.close()
    browser.close()
print("PASS two age-specific Biomimicry posters, separate website backgrounds, cloud draft and A4 export")
