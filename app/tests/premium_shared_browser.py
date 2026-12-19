"""Shared Premium browser acceptance with synthetic groups, never live data."""
import copy
import os
import re
from playwright.sync_api import expect, sync_playwright

BASE=os.getenv("SPACETECH_CENTRAL_URL","http://127.0.0.1:8001/poster-prompt-pitch/app")
groups={code:{"id":f"00000000-0000-4000-8000-00000000000{i}","code":code,"revision":1,
  "state":{"language":"he","values":{"poster-project":name},"media":{},"design":{}}}
  for i,(code,name) in enumerate([("123456","מיזם ראשון"),("654321","מיזם שני")],1)}
sessions={}
failed_saves=set()
failed_loads=set()
def rpc(route):
    req=route.request.post_data_json
    action,p=req["p_action"],req["p"]
    assert p["program"]=="premium"
    token=p.get("session")
    if action=="resume" and p.get("code") in groups:
        group=groups[p["code"]];sessions[token]=group["id"]
    else:
        group=next((x for x in groups.values() if x["id"]==p.get("id")),None)
        if not group or sessions.get(token)!=group["id"]:
            route.fulfill(json={"error":"denied"});return
    if action=="load" and group["id"] in failed_loads:
        route.fulfill(status=503,json={});return
    if action=="save":
        if group["id"] in failed_saves:
            route.fulfill(status=503,json={});return
        if group["revision"]!=p["revision"]:
            route.fulfill(json={"error":"conflict"});return
        group["state"]=copy.deepcopy(p["state"]);group["revision"]+=1
    route.fulfill(json={**group,"recoveryKey":("12" if group["code"]=="123456" else "34")*32})
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    context=browser.new_context(service_workers="block",viewport={"width":1440,"height":900})
    page=context.new_page()
    page.clock.install()
    context.route("**/rest/v1/rpc/central_poster",rpc)
    context.route("**/rest/v1/rpc/central_poster_end_session",lambda r:r.fulfill(status=204))
    for entry in ("","research/","prompt/","pitch/","presentation/"):
        page.goto(f"{BASE}/premium/{entry}?mode=cloud")
        expect(page.locator(".spacetech-group-login #group-code")).to_be_visible()
        expect(page.locator(".module-shell-nav")).to_be_hidden()
        expect(page.locator("html")).to_have_attribute("data-ui-theme","premium-light")
        expect(page.locator(".module-shell-main")).to_have_css("background-color","rgb(255, 255, 255)")
        assert "url(" not in page.locator("#module-shell").evaluate("(el)=>getComputedStyle(el).backgroundImage")
    page.goto(f"{BASE}/premium/hub/?mode=cloud")
    page.locator("#group-code").fill("123456")
    page.get_by_role("button",name="כניסה",exact=True).click()
    expect(page.get_by_text("קוד הקבוצה: 123456")).to_be_visible()
    # A transient network error must not discard the active group's session.
    failed_loads.add(groups["123456"]["id"])
    page.reload()
    expect(page.get_by_role("button",name="ניסיון חיבור מחדש")).to_be_visible()
    assert page.evaluate("JSON.parse(sessionStorage.getItem('central_group_session_v1')).code")=="123456"
    failed_loads.clear()
    page.get_by_role("button",name="ניסיון חיבור מחדש").click()
    expect(page.get_by_text("קוד הקבוצה: 123456")).to_be_visible()
    header=page.locator(".spacetech-group-header")
    nav=header.locator("nav a")
    expect(page.locator(".hub-step")).to_have_count(5)
    expect(header.locator(".spacetech-header-brand strong")).to_have_text("Premium")
    expect(header).to_have_css("background-color","rgb(255, 255, 255)")
    page.locator("[data-step=poster]").click()
    expect(page.locator("#poster-project")).to_have_value("מיזם ראשון")
    expect(nav.nth(2)).to_have_attribute("aria-current","page")
    # Pending edits protect a refresh. A confirmed save releases the guard.
    assert page.evaluate("""() => {
      posterEditor.markChanged();
      return !window.dispatchEvent(new Event('beforeunload', {cancelable: true}));
    }""")
    expect(page.locator(".poster-cloud-toolbar [role=status]")).to_have_text("נשמר")
    assert page.evaluate("window.dispatchEvent(new Event('beforeunload', {cancelable: true}))")
    # Recover an unsent edit after a new document and a fresh group handshake.
    failed_saves.add(groups["123456"]["id"])
    page.locator("#poster-project").fill("טיוטה לשחזור")
    expect(page.locator(".poster-cloud-toolbar [role=status]")).to_contain_text("השמירה נכשלה")
    page.close()
    page=context.new_page()
    page.clock.install()
    header=page.locator(".spacetech-group-header")
    nav=header.locator("nav a")
    page.goto(f"{BASE}/premium/hub/?mode=cloud")
    page.locator("#group-code").fill("654321")
    page.get_by_role("button",name="כניסה",exact=True).click()
    expect(page.get_by_text("קוד הקבוצה: 654321")).to_be_visible()
    page.locator("[data-step=poster]").click()
    expect(page.locator("#poster-project")).to_have_value("מיזם שני")
    page.evaluate("sessionStorage.removeItem('central_group_session_v1')")
    page.goto(f"{BASE}/premium/hub/?mode=cloud")
    page.locator("#group-code").fill("123456")
    page.get_by_role("button",name="כניסה",exact=True).click()
    expect(page.get_by_text("קוד הקבוצה: 123456")).to_be_visible()
    failed_saves.clear()
    page.locator("[data-step=poster]").click()
    expect(page.locator("#poster-project")).to_have_value("טיוטה לשחזור")
    expect(page.locator(".poster-cloud-toolbar [role=status]")).to_have_text("נשמר")
    page.locator("#poster-project").fill("מיזם ראשון")
    expect(page.locator(".poster-cloud-toolbar [role=status]")).to_have_text("נשמר")
    page.locator("[data-tab=students]").click()
    expect(page.locator("#panel-poster-school")).to_be_visible()
    expect(page.locator("#sp")).to_have_css("background-color","rgb(255, 255, 255)")
    expect(page.locator("body")).to_have_css("background-color","rgb(243, 245, 247)")
    expect(nav.nth(2)).to_have_css("background-color","rgb(23, 59, 96)")
    assert page.evaluate("getComputedStyle(document.body,'::before').content")=="none"
    page.locator("#panel-poster-school").fill("בית ספר לבדיקה")
    page.locator("#panel-poster-class").fill("ו1")
    expect(page.locator("#poster-school")).to_have_value("בית ספר לבדיקה")
    page.locator("[data-tab=content]").click()
    expect(page.locator("#fill-list #panel-poster-school")).to_have_count(0)
    expect(page.locator("#poster-submit")).to_have_text("שליחה")
    expect(page.locator("#poster-background-gallery button")).to_have_count(7)
    expect(page.locator("#poster-project")).to_have_attribute("maxlength","40")
    page.locator("#poster-visualization").click()
    expect(nav.nth(1)).to_have_attribute("aria-current","page")
    assert groups["123456"]["state"]["values"]["poster-school"]=="בית ספר לבדיקה"
    nav.nth(3).click()
    role=page.locator("input[id^=pitch-role-]").first
    role.fill("דובר ראשון")
    nav.nth(2).click()
    expect(nav.nth(2)).to_have_attribute("aria-current","page")
    assert "דובר ראשון" in groups["123456"]["state"]["modules"]["pitch"]["state"]["roles"].values()
    assert groups["123456"]["state"]["values"]["poster-project"]=="מיזם ראשון"
    for width,language in ((1440,"he"),(390,"ar")):
        page.set_viewport_size({"width":width,"height":900})
        page.goto(f"{BASE}/premium/hub/?mode=cloud&lang={language}")
        expect(header).to_have_attribute("lang",language)
        for index in range(5):
            (nav.nth(index) if index else page.locator("[data-step=research]")).click()
            expect(nav.nth(index)).to_have_attribute("aria-current","page")
            expect(header).to_have_attribute("lang",language)
            assert header.evaluate("(el)=>el.scrollWidth<=el.clientWidth+1"),(width,language,index)
            assert "/premium/" in page.url
            expect(header).to_have_css("background-color","rgb(255, 255, 255)")
            expect(nav.nth(index)).to_have_css("background-color","rgb(23, 59, 96)")
    page.goto(f"{BASE}/premium/hub/?mode=cloud")
    page.get_by_role("button",name="יציאה מהקבוצה").click()
    page.locator("#group-code").fill("654321")
    page.get_by_role("button",name="כניסה",exact=True).click()
    expect(page.get_by_text("קוד הקבוצה: 654321")).to_be_visible()
    page.locator("[data-step=pitch]").click()
    expect(role).to_have_value("")
    page.clock.fast_forward(15 * 60 * 1000 + 500)
    expect(role).to_be_visible()
    page.clock.fast_forward(100 * 60 * 1000)
    expect(page.locator("#group-idle-warning")).to_be_visible()
    page.get_by_role("button",name="המשך עבודה",exact=True).click()
    expect(page.locator("#group-idle-warning")).to_have_count(0)
    page.clock.fast_forward(120 * 60 * 1000 + 500)
    expect(page.locator("#group-code")).to_be_visible()
    page.goto(f"{BASE}/spacetech/hub/?mode=cloud")
    expect(page.locator("#group-code")).to_be_visible()
    assert page.locator("html").get_attribute("data-ui-theme") is None
    browser.close()
print("PASS Premium shared group gate, header, metadata, guarded saves, 7 backgrounds and group isolation")
