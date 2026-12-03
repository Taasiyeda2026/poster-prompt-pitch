"""Verify independent course theme and exact scientific poster fields with synthetic cloud data."""
import copy, os, io
import fitz
from playwright.sync_api import expect, sync_playwright
BASE=os.getenv("SPACETECH_CENTRAL_URL","http://127.0.0.1:8001/poster-prompt-pitch/app")
group={"id":"00000000-0000-4000-8000-000000000071","code":"912345","revision":1,
       "state":{"values":{"poster-project":"מיזם מדעי","prob":"בעיה לבדיקה"},"design":{},"media":{},"language":"he"}}
sessions=set()
def rpc(route):
    req=route.request.post_data_json
    action,p=req["p_action"],req["p"]
    assert p["program"]=="rokhim-olam"
    if action=="resume" and p.get("code")==group["code"]:
        sessions.add(p["session"])
    elif p.get("session") not in sessions or p.get("id")!=group["id"]:
        route.fulfill(json={"error":"denied"});return
    if action=="save":
        if p["revision"]!=group["revision"]:
            route.fulfill(json={"error":"conflict"});return
        group["state"]=copy.deepcopy(p["state"]);group["revision"]+=1
    route.fulfill(json=group)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    page=browser.new_page(service_workers="block",viewport={"width":1440,"height":1000})
    errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.route("**/rest/v1/rpc/central_poster",rpc)
    page.route("**/rest/v1/rpc/central_poster_end_session",lambda r:r.fulfill(status=204))
    page.goto(f"{BASE}/rokhim-olam/?mode=cloud")
    expect(page.locator("#group-code")).to_be_visible(timeout=20000)
    expect(page.locator("html")).to_have_attribute("data-ui-theme","rokhim-light")
    page.locator("#group-code").fill("912345")
    page.get_by_role("button",name="כניסה",exact=True).click()
    expect(page.locator("#poster-project")).to_have_value("מיזם מדעי")
    header=page.locator(".spacetech-group-header")
    expect(header.locator("nav a")).to_have_count(3)
    expect(header).to_have_css("background-color","rgb(255, 255, 255)")
    expect(page.locator("body")).to_have_css("background-color","rgb(237, 244, 250)")
    expect(page.locator("#poster-background-gallery button[data-background-id]")).to_have_count(2)
    expect(page.locator("[data-background-id=shared-bg41]")).to_have_attribute("aria-pressed","true")
    expect(page.locator("#poster .box")).to_have_count(9)
    expect(page.locator("#poster .image-box")).to_have_count(3)
    page.locator("[data-tab=content]").click()
    expect(page.locator("#panel-prob")).to_have_value("בעיה לבדיקה")
    page.locator("#panel-bio").fill("בדקנו את הצורך במוצר מתאים.")
    page.locator("[data-tab=students]").click()
    page.locator("#panel-poster-school").fill("בית ספר לבדיקה")
    page.locator("#panel-poster-class").fill("ו1")
    expect(page.locator("#poster-school")).to_have_value("בית ספר לבדיקה")
    page.locator("[data-tab=design]").click()
    page.locator("[data-background-id=shared-bg42]").click()
    expect(page.locator("[data-background-id=shared-bg42]")).to_have_attribute("aria-pressed","true")
    page.locator(".spacetech-header-nav a").nth(1).click()
    expect(page.locator("input[id^=pitch-role-]")).to_have_count(4)
    assert group["state"]["values"]["bio"]=="בדקנו את הצורך במוצר מתאים."
    assert group["state"]["values"]["poster-school"]=="בית ספר לבדיקה"
    page.locator(".spacetech-header-nav a").nth(2).click()
    expect(page.locator(".module-card")).to_have_count(6)
    page.locator(".spacetech-header-nav a").nth(0).click()
    expect(page.locator("#bio")).to_have_value("בדקנו את הצורך במוצר מתאים.")
    expect(page.locator("[data-background-id=shared-bg42]")).to_have_attribute("aria-pressed","true")
    page.emulate_media(media="print")
    pdf=page.pdf(prefer_css_page_size=True,print_background=True)
    doc=fitz.open(stream=pdf,filetype="pdf")
    assert len(doc)==1
    assert abs(doc[0].rect.width-595.28)<3 and abs(doc[0].rect.height-841.89)<3
    page.emulate_media(media="screen")
    assert not errors,errors
    page.goto(f"{BASE}/rokhim-olam/?mode=cloud&lang=ar")
    expect(header).to_have_attribute("lang","ar")
    expect(page.locator("#bio")).to_have_value("בדקנו את הצורך במוצר מתאים.")
    browser.close()
print("PASS Rokhim Olam fixed A4, legacy questions, background choices, shared cloud and original modules")
