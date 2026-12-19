"""Test source-approved age-specific posters and separate site backgrounds."""
import os, copy, io, re
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from PIL import Image, ImageDraw
import fitz
from playwright.sync_api import expect,sync_playwright
BASE=os.getenv("SPACETECH_CENTRAL_URL","http://127.0.0.1:8001/poster-prompt-pitch/app")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    for level in ["elementary","middle"]:
        program="biomimicry-"+level
        group={"id":"00000000-0000-4000-8000-000000000081","code":"912345","revision":1,"state":{"values":{"poster-project":"מיזם בהשראת הטבע","organism":"שממית"},"language":"he","design":{},"media":{}}}
        if level=="elementary":
            group["state"]["values"].update({
                "prototype":"תיאור דגם מקורי", "process":"תהליך תכנון מקורי", "test":"משוב ושיפור משולבים מהגרסה הקודמת",
                "problem":"בעיה קיימת "*7, "question":"שאלת חקר קיימת "*6,
            })
            assert len(group["state"]["values"]["problem"])>70
            assert len(group["state"]["values"]["question"])>75
        original=copy.deepcopy(group["state"]["values"])
        sessions=set()
        media={}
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
        hub_research_requests=[]
        def research_rpc(route):
            if "/hub/" in page.url:
                hub_research_requests.append(page.url)
            route.fulfill(json={})
        page.route("**/rest/v1/rpc/research_group_workspace",research_rpc)
        # The elementary pitch workspace reads its own module plus the
        # research/product source modules. Keep those reads deterministic in CI.
        def project_module_rpc(route):
            req=route.request.post_data_json
            assert req["p_action"]=="read"
            assert req["p"]["program"]==program
            assert req["p"]["module"] in {"pitch","research","product"}
            route.fulfill(json={
                "schemaVersion":1,
                "revision":0,
                "status":"not_started",
                "state":{},
            })
        page.route("**/rest/v1/rpc/biomimicry_project_module",project_module_rpc)
        page.route("**/rest/v1/rpc/central_poster_end_session",lambda r:r.fulfill(status=204))
        def route_media(route):
            key=parse_qs(urlsplit(route.request.url).query)["image"][0]
            if route.request.method=="PUT":
                media[key]=route.request.post_data_buffer
                route.fulfill(status=204)
            elif key in media:
                route.fulfill(body=media[key],content_type="image/png")
            else:
                route.fulfill(status=404)
        page.route("**/functions/v1/central-poster-media?*",route_media)
        page.goto(f"{BASE}/{program}/?mode=cloud")
        expect(page.locator("#group-code")).to_be_visible(timeout=20000)
        expect(page.locator("html")).to_have_attribute("data-ui-theme",program)
        assert f"/assets/ui/{program}.webp" in page.locator("#module-shell").evaluate("(el)=>getComputedStyle(el).backgroundImage")
        page.locator("#group-code").fill("912345")
        page.get_by_role("button",name="כניסה",exact=True).click()
        expect(page.locator(".spacetech-group-header")).to_be_visible()
        if level=="elementary":
            expect(page.locator(".spacetech-header-group-title")).to_have_text("מיזם בהשראת הטבע")
        else:
            expect(page.locator(".spacetech-header-group-title")).to_have_count(0)
        expect(page.locator("#poster-project")).to_have_value("מיזם בהשראת הטבע")
        expect(page.locator("#poster .exhibition-section-heading")).to_have_count(2)
        expect(page.locator("#poster .image-box")).to_have_count(3)
        expect(page.locator("#poster .exhibition-image-caption")).to_have_count(2 if level=="elementary" else 3)
        expected=["white"]+["shared-bg"+str(n) for n in ([43,44,45,46,47,48,49] if level=="elementary" else [43,44,45,48,46,19,30,37])]
        assert page.locator("#poster-background-gallery [data-background-id]").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.backgroundId)")==expected
        expect(page.locator("[data-background-id=white]")).to_have_attribute("aria-pressed","true")
        assert f"/assets/ui/{program}.webp" in page.locator("body").evaluate("(el)=>getComputedStyle(el).backgroundImage")
        assert "white-v1.svg" in page.locator("#approved-bg-image").get_attribute("src")
        page.locator("[data-tab=content]").click()
        expect(page.locator("#panel-organism")).to_have_value("שממית")
        expect(page.locator("#panel-system")).to_have_count(1 if level=="elementary" else 0)
        if level=="elementary":
            specs=[
                ("poster-project","מה שם המוצר שלנו?",40),
                ("short-desc","על מה עוסקת העבודה שלנו?",115),
                ("problem","מה הבעיה שזיהינו?",70),
                ("need","מה הצורך שזיהינו בעקבות הבעיה?",70),
                ("organism","איזה אורגניזם חקרנו?",40),
                ("system","איזו מערכת באורגניזם חקרנו?",30),
                ("mechanism","איך המנגנון שחקרנו פועל בטבע?",115),
                ("function","מה המנגנון מאפשר לאורגניזם לעשות?",95),
                ("question","מה שאלת החקר שלנו?",75),
                ("product","מה המוצר שפיתחנו ולמה הוא משמש?",95),
                ("solution","איך שילבנו את המנגנון שחקרנו בטבע במוצר שלנו?",115),
                ("feedback","איזה משוב קיבלנו על המוצר שפיתחנו?",60),
                ("improvement","מה נרצה לשפר במוצר שלנו בעקבות המשוב שקיבלנו?",60),
                ("conclusion","מה למדנו מהטבע?",115),
            ]
            assert page.locator("#fill-list .edit-card label[for^=panel-]").all_inner_texts()==[label for _,label,_ in specs]
            for id,label,maxlen in specs:
                expect(page.locator("#panel-"+id)).to_have_attribute("maxlength",str(maxlen))
            # Empty/short fields must stay compact and long values remain readable.
            for field in ["need","feedback","improvement","system"]:
                expect(page.locator("#panel-"+field)).to_be_visible()
                assert page.locator("#panel-"+field).evaluate("(el)=>el.offsetHeight")<=56
            for field in ["mechanism","solution","product"]:
                assert page.locator("#panel-"+field).evaluate("(el)=>el.offsetHeight")<=60
            expect(page.locator("#poster .box")).to_have_count(11)
            expect(page.locator("#c-question .bq")).to_have_count(0)
            expect(page.locator("#c-organism,#c-prototype,#c-process,#c-test")).to_have_count(0)
            expect(page.locator("#poster .counter:visible")).to_have_count(0)
            expect(page.locator("#image-box-1 [data-caption-field]")).to_have_text("שממית")
            expect(page.locator("#panel-problem")).to_have_value(original["problem"])
            expect(page.locator("#panel-question")).to_have_value(original["question"])
            expect(page.locator("#panel-need")).to_have_value("")
            expect(page.locator("#panel-feedback")).to_have_value("")
            expect(page.locator("#panel-improvement")).to_have_value("")
            page.locator("#panel-need").fill("הצורך במוצר שנצמד למשטח חלק")
            assert page.evaluate("posterEditor.flush()")
            for key in ["prototype","process","test","problem","question"]:
                assert group["state"]["values"][key]==original[key], key
            page.locator("[data-tab=students]").click()
            expect(page.locator("#elementary-legacy-answers")).to_have_count(1)
            page.locator("#elementary-legacy-answers summary").click()
            expect(page.locator("#elementary-legacy-answers")).to_contain_text(original["test"])
            page.locator("[data-tab=content]").click()
            for id,label,maxlen in specs:
                sample="חקרנו את הטבע ופיתחנו פתרון שימושי "
                value=(sample*((maxlen//len(sample))+1))[:maxlen]
                page.locator("#panel-"+id).fill(value)
                expect(page.locator("#panel-counter-"+id)).to_have_text(f"{maxlen}/{maxlen}")
                assert page.locator("#panel-"+id).evaluate("(el)=>el.tagName==='INPUT'||el.scrollHeight<=el.clientHeight+2"),id
            page.evaluate("document.fonts.ready")
            assert not page.evaluate("posterAnswersOverflow()"), page.evaluate("Array.from(document.querySelectorAll('#poster .box textarea')).map(e=>[e.id,e.scrollHeight,e.clientHeight])")
            expect(page.locator("#c-question textarea")).to_have_css("font-weight","700")
            def box(id):
                return page.locator("#"+id).bounding_box()
            for right,left in [("c-problem","c-need"),("c-feedback","c-improvement")]:
                r,l=box(right),box(left)
                assert r["x"]>l["x"]+l["width"] and abs(r["width"]-l["width"])<1 and abs(r["height"]-l["height"])<1
            arrow=page.locator(".elementary-feedback-arrow")
            expect(arrow).to_have_text("←")
            assert box("c-improvement")["x"]+box("c-improvement")["width"]<=arrow.bounding_box()["x"]<box("c-feedback")["x"]
            examples={
                "poster-project":"נעל אחיזה בהשראת השממית",
                "short-desc":"חקרנו כיצד השממית נצמדת למשטחים ופיתחנו נעל המסייעת ללכת בבטחה על משטח חלק.",
                "problem":"אנשים עלולים להחליק על משטחים חלקים.",
                "need":"נעל בטוחה עם אחיזה טובה יותר.",
                "organism":"שממית הבתים",
                "system":"כפות הרגליים",
                "mechanism":"שערות זעירות בכפות הרגליים יוצרות מגע קרוב עם המשטח ומאפשרות אחיזה.",
                "function":"לטפס על קירות חלקים ולהיצמד למשטחים.",
                "question":"איך נוכל לשפר אחיזה של סוליית נעל בהשראת השממית?",
                "product":"נעל עם סוליה מיוחדת המסייעת בהליכה על משטחים חלקים.",
                "solution":"עיצבנו סוליה בעלת מרקם עם בליטות קטנות בהשראת כפות הרגליים של השממית.",
                "feedback":"הסוליה מעניקה אחיזה טובה אך דרושה גמישות.",
                "improvement":"נבדוק חומר גמיש יותר ונשפר את צורת הבליטות.",
                "conclusion":"למדנו שמבנים זעירים בטבע יכולים לעזור לנו לפתח מוצרים שימושיים.",
            }
            for id,value in examples.items():
                page.locator("#panel-"+id).fill(value)
            for slot,color,label in [("main","#a2c5cb","MODEL"),("1","#a8bc83","GECKO"),("2","#ded1ad","DETAIL")]:
                im=Image.new("RGB",(1000,700),color)
                draw=ImageDraw.Draw(im)
                draw.ellipse((100,130,900,570),fill="#315f49")
                draw.text((500,350),label,fill="white",anchor="mm",font_size=54)
                buf=io.BytesIO();im.save(buf,format="PNG")
                page.locator("#img-"+slot+"-file").set_input_files({"name":slot+".png","mimeType":"image/png","buffer":buf.getvalue()})
            assert page.evaluate("posterEditor.flush()")
            assert set(group["state"]["media"])=={"main","one","two"}
            page.reload()
            expect(page.locator("#poster-project")).to_have_value(examples["poster-project"])
            expect(page.locator("#image-box-1 [data-caption-field]")).to_have_text(examples["organism"])
            page.evaluate("Promise.all(Array.from(document.querySelectorAll('#poster .image-box img')).map(e=>e.decode()))")
            for key in ["prototype","process","test"]:
                assert group["state"]["values"][key]==original[key]
            page.locator("[data-tab=content]").click()
            output=Path("test-results/biomimicry-elementary")
            output.mkdir(parents=True,exist_ok=True)
            # Capture the actual editor at a viewport tall enough for its
            # fixed header and scrollable panel, without overlays or cropping.
            page.set_viewport_size({"width":1440,"height":1600})
            page.evaluate("window.scrollTo(0,0)")
            page.wait_for_timeout(350)
            page.locator("#poster").screenshot(path=str(output/"poster.png"))
            page.set_viewport_size({"width":1440,"height":2700})
            page.evaluate("""() => { window.scrollTo(0,0); document.querySelector('#sp .spb').scrollTop=0; }""")
            page.wait_for_timeout(350)
            page.locator("#fill-list").screenshot(path=str(output/"fill-panel.png"))
            page.set_viewport_size({"width":1440,"height":1600})
            page.evaluate("window.scrollTo(0,0)")
            page.wait_for_timeout(350)
            page.emulate_media(media="print")
            pdf=page.pdf(prefer_css_page_size=True,print_background=True)
            (output/"poster-a4.pdf").write_bytes(pdf)
            with fitz.open(stream=pdf,filetype="pdf") as proof:
                assert len(proof)==1
                assert "←" in proof[0].get_text()
            page.emulate_media(media="screen")
            print("PASS elementary exact questions, legacy preservation, independent fields, max lengths, three images, layout and print",flush=True)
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
        if level=="elementary":
            # A direct stage request from the group hub must leave the hub
            # immediately and retain the group's title in the stage header.
            hub_research_requests.clear()
            page.goto(f"{BASE}/{program}/hub/?mode=cloud&open=pitch")
            expect(page).to_have_url(re.compile(r"/biomimicry-elementary/pitch/\?mode=cloud$"),timeout=20000)
            assert not hub_research_requests, hub_research_requests
            expect(page.locator(".spacetech-group-header")).to_be_visible()
            expect(page.locator(".spacetech-header-group-title")).to_have_text("נעל אחיזה בהשראת השממית")
        page.close()
    browser.close()
print("PASS two age-specific Biomimicry posters, separate website backgrounds, cloud draft and A4 export")
