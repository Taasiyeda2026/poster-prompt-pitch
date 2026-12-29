"""Smoke-test the student browser path against the disposable local Supabase stack."""
import base64
import io
import json
import os
import re
from urllib.parse import urlsplit
from pathlib import Path

import fitz

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from print_preflight import preflight


def main():
    directory = Path('/tmp/poster-phase3-stack')
    identities = json.loads((directory / 'fixture-roles.json').read_text())
    runtime = json.loads((directory / 'public-runtime.json').read_text())
    assert runtime['url'] == 'http://127.0.0.1:18556'
    runtime['posterPrintUrl'] = 'http://127.0.0.1:8057/api/poster-pdf'

    open_contexts = []

    def close_page(page):
        context = getattr(page, '_staging_context', None)
        page.close()
        if context:
            try:
                open_contexts.remove(context)
            except ValueError:
                pass
            context.close()

    def new_page(browser):
        context = browser.new_context(service_workers='block')
        context.add_init_script('window.posterCloudConfig = ' + json.dumps(runtime))
        context.add_init_script("window.print = () => { window.printInvoked = true; };")
        def handle_dialog(dialog):
            # Allow reloads and confirm submission of the deliberately incomplete fixtures.
            incomplete = dialog.type == 'confirm' and (
                'עדיין ריקים' in dialog.message or 'حقول الملصق فارغة' in dialog.message)
            if dialog.type == 'beforeunload' or (incomplete and not hasattr(context, '_cancel_submission')):
                dialog.accept()
            else:
                dialog.dismiss()
        context.on('dialog', handle_dialog)
        context.route('**/*', lambda route: route.continue_()
                      if urlsplit(route.request.url).hostname == '127.0.0.1' else route.abort())
        context.route('**/app/cloud-runtime.json', lambda route: route.fulfill(json=runtime))
        open_contexts.append(context)
        page = context.new_page()
        page._staging_context = context
        return page
    screenshots = os.getenv('POSTER_ACCEPTANCE_SCREENSHOTS')
    def capture(page, name):
        if screenshots:
            directory = Path(screenshots)
            directory.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=directory / (name + '.png'))
    code = identities['instructor_code']
    assert len(code) == 4 and code.isdecimal()
    image = io.BytesIO()
    Image.new('RGB', (12, 12), '#1c4164').save(image, 'PNG')
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or '/usr/bin/chromium')
        for program, activity in [
            ('premium', 'premium-52279'), ('rokhim-olam', 'qa-ro'),
            ('biomimicry-elementary', 'qa-be'), ('biomimicry-middle', 'qa-bm'),
            ('artificial-intelligence', 'qa-ai'), ('applied-ai', 'qa-applied'),
        ]:
            print(f'Testing browser profile: {program}', flush=True)
            page = new_page(browser)
            page.goto(f'http://127.0.0.1:8056/app/{program}/?mode=cloud&view=create')
            page.locator('#poster-access-content input').fill(code)
            with page.expect_response(lambda response:
                response.url.endswith('/rpc/central_poster')
                and response.request.post_data_json.get('p_action') == 'activities') as loaded:
                page.get_by_role('button', name='המשך', exact=True).click()
            activities = loaded.value.json()
            assert activity in [item['id'] for item in activities.get('activities', [])], activities.get('error')
            page.locator('#poster-access-content select').select_option(activity)
            page.get_by_role('button', name='יצירת פוסטר', exact=True).click()
            expect(page.locator('#tab-students')).to_be_visible()
            page.locator('[data-tab="content"]').click()
            title = 'דפדפן מול סביבת בדיקות מבודדת'
            page.locator('#panel-poster-project').fill(title)
            if program in ('artificial-intelligence', 'applied-ai'):
                title_he = 'יישומי AI' if program == 'applied-ai' else 'בינה מלאכותית'
                expect(page.locator('.spacetech-group-header strong')).to_have_text(title_he)
                expect(page.locator('html')).to_have_attribute('data-poster-template','artificial-intelligence')
                profile = json.loads(Path('app/programs/artificial-intelligence.json').read_text())
                assert {name for name, enabled in profile['modules'].items() if enabled} == {'poster', 'prompt'}
                expect(page.locator('#poster-visualization')).to_be_visible()
                assert [q['id'] for q in profile['questions']] == [
                    'poster-project', 'solution-type', 'short-desc', 'problem', 'target', 'research-question',
                    'research1', 'findings', 'requirements1', 'requirements2', 'solution', 'ai-integration',
                    'ai-tool-1', 'ai-tool-use-1', 'ai-tool-2', 'ai-tool-use-2',
                    'ai-tool-3', 'ai-tool-use-3', 'ai-tool-4', 'ai-tool-use-4',
                    'use1', 'use2', 'use3', 'feedback', 'improvement', 'value', 'slogan',
                ]
                expect(page.locator('#c-tools .ai-tool-card:visible')).to_have_count(0)
                for question in profile['questions']:
                    field = page.locator('#panel-' + question['id'])
                    limit = question['maxLength']
                    if question['kind'] == 'productType':
                        assert field.locator('option').evaluate_all('(options) => options.map(o => o.value)') == ['', 'app', 'web', 'smart']
                        before = page.locator('#main-image-box').evaluate('(el) => el.style.cssText')
                        for kind in ('app', 'web', 'smart'):
                            field.select_option(kind)
                            assert page.locator('#main-image-box').evaluate('(el) => el.style.cssText') == before
                        field.select_option('app')
                        continue
                    expect(field).to_have_attribute('maxlength', str(limit))
                    sample = ('תשובה ארוכה עם מילים לבדיקה ודיוק הפריסה ' * 8)[:limit]
                    if question['id'] == 'slogan':
                        sample = 'W' * limit
                    field.fill(sample)
                    if question['id'] == 'poster-project':
                        title = sample
                    expect(page.locator('#panel-counter-' + question['id'])).to_have_text(f'{limit}/{limit}')
                expect(page.locator('#c-tools .ai-tool-card:visible')).to_have_count(4)
                expect(page.locator('#panel-ai-integration')).to_have_attribute('maxlength', '100')
                expect(page.locator('#panel-ethical-dilemma')).to_have_count(0)
                expect(page.locator('#panel-research2')).to_have_count(0)
                page.set_viewport_size({'width': 390, 'height': 800})
                for tab in ('students', 'content', 'design'):
                    page.locator(f'[data-tab="{tab}"]').click()
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                expect(page.locator('[data-background-id="ai-course"]')).to_have_count(0)
                background = page.locator('[data-background-id="shared-bg38"]')
                background.click()
                expect(background).to_have_attribute('aria-pressed', 'true')
                page.locator('[data-tab="content"]').click()
                page.set_viewport_size({'width': 1440, 'height': 900})
            page.locator('#img-main-file').set_input_files(
                {'name': 'test.png', 'mimeType': 'image/png', 'buffer': image.getvalue()})
            if program in ('artificial-intelligence', 'applied-ai'):
                for slot in ('1', '2'):
                    page.locator(f'#img-{slot}-file').set_input_files(
                        {'name': f'test-{slot}.png', 'mimeType': 'image/png', 'buffer': image.getvalue()})
            expect(page.locator('.poster-cloud-toolbar [role=status]')).to_have_text('נשמר', timeout=10000)
            page.reload()
            if program in ('artificial-intelligence', 'applied-ai'):
                page.locator('[data-tab="design"]').click()
                expect(page.locator('[data-background-id="ai-course"]')).to_have_count(0)
                expect(page.locator('[data-background-id="shared-bg38"]')).to_have_attribute('aria-pressed', 'true')
            page.locator('[data-tab="content"]').click()
            expect(page.locator('#panel-poster-project')).to_have_value(title)
            if program in ('artificial-intelligence', 'applied-ai'):
                expect(page.locator('#poster-solution-description')).to_contain_text('תשובה ארוכה')
                expect(page.locator('#school-logo-img')).to_be_visible()
                assert page.locator('#school-logo-img').evaluate('(image) => image.complete && image.naturalWidth > 0')
                expect(page.locator('#c-ethics')).to_have_count(0)
                expect(page.locator('#c-tools .ai-tool-card:visible')).to_have_count(4)
                expect(page.locator('#panel-solution-type')).to_have_value('app')
                expect(page.locator('#slogan-output')).to_have_text('W' * 50)
                for slot in ('main', '1', '2'):
                    assert page.locator(f'#img-{slot}').evaluate('(img) => img.complete && img.naturalWidth > 0')
                for field in ('ai-tool-4', 'ai-tool-use-4'):
                    page.locator('#panel-' + field).fill('')
                expect(page.locator('#c-tools .ai-tool-card:visible')).to_have_count(3)
                assert page.evaluate('!posterAnswersOverflow()')
                # Fail a save in the browser only, leaving the isolated server untouched.
                def lose_save(route):
                    if route.request.method == 'POST' and route.request.post_data_json.get('p_action') == 'save':
                        route.abort()
                    else:
                        route.fallback()
                endpoint = '**/rest/v1/rpc/central_poster'
                page.route(endpoint, lose_save)
                page.locator('#panel-poster-project').fill('טיוטת קבלה ששוחזרה')
                expect(page.locator('.poster-cloud-toolbar [role=status]')).to_contain_text('השמירה נכשלה')
                page.unroute(endpoint, lose_save)
                page.reload()
                page.locator('[data-tab="content"]').click()
                expect(page.locator('#panel-poster-project')).to_have_value('טיוטת קבלה ששוחזרה')
                expect(page.locator('.poster-cloud-toolbar [role=status]')).to_have_text('נשמר', timeout=10000)
                assert page.evaluate('''() => {
                    const footer = document.querySelector('#slogan-output');
                    return footer.scrollHeight <= footer.clientHeight && footer.scrollWidth <= footer.clientWidth;
                }''')
            page.evaluate("window.print=()=>window.acceptancePrinted=true")
            page.locator('#poster-pdf').click()
            page.wait_for_function('window.acceptancePrinted === true')
            with fitz.open(stream=page.pdf(prefer_css_page_size=True, print_background=True), filetype='pdf') as pdf:
                assert len(pdf) == 1
                assert abs(pdf[0].rect.width - 595) < 3 and abs(pdf[0].rect.height - 842) < 3
            if program in ('artificial-intelligence', 'applied-ai'):
                page.locator('.spacetech-group-header').get_by_role('button', name='العربية').click()
                expect(page.locator('#poster')).to_have_attribute('lang', 'ar')
                title_ar = 'تطبيقات الذكاء الاصطناعي' if program == 'applied-ai' else 'الذكاء الاصطناعي'
                expect(page.locator('.spacetech-group-header strong')).to_have_text(title_ar)
                page.locator('[data-tab="content"]').click()
                expect(page.locator('label[for="panel-poster-project"]')).to_have_text('اسم المشروع')
                page.evaluate("window.print=()=>window.acceptancePrinted=true")
                page.locator('#poster-pdf').click()
                page.wait_for_function('window.acceptancePrinted === true')
                with fitz.open(stream=page.pdf(prefer_css_page_size=True, print_background=True), filetype='pdf') as pdf:
                    assert len(pdf) == 1
                page.locator('.spacetech-group-header').get_by_role('button', name='עברית').click()
                expect(page.locator('#poster')).to_have_attribute('lang', 'he')
                page.locator('[data-tab="content"]').click()
            if program in ('artificial-intelligence', 'applied-ai'):
                ai_example = 'המלצות מותאמות לפי תשובות המשתמש'
                page.locator('#panel-ai-integration').fill(ai_example)
                lang = 'ar' if program == 'applied-ai' else 'he'
                if lang == 'ar':
                    page.locator('.spacetech-group-header').get_by_role('button', name='العربية').click()
                    # The header ignores navigation while the switch is still saving.
                    expect(page.locator('#poster')).to_have_attribute('lang', 'ar')
                    page.locator('[data-tab="content"]').click()
                page.locator('#poster-visualization').click()
                page.wait_for_url(re.compile(r'/prompt/'))
                expect(page.locator('#prompt-field-aiIntegration')).to_have_value(ai_example)
                expect(page.locator('#prompt-field-name')).to_have_value('טיוטת קבלה ששוחזרה')
                expect(page.locator('input[name="prompt-kind"][value="app"]')).to_be_checked()
                expect(page.locator('input[name="prompt-space"]')).to_have_count(0)
                page.locator('.prompt-wizard-nav .prompt-wizard-primary').click()
                expect(page.locator('#prompt-field-appearance')).to_be_visible()
                expect(page.locator('#prompt-field-operation')).not_to_have_value('')
                page.locator('#prompt-field-appearance').fill('מסך נקי עם כפתור במרכז')
                page.locator('.prompt-wizard-nav .prompt-wizard-primary').click()
                output = page.locator('.module-prompt-output')
                expect(output).to_contain_text(ai_example)
                expect(output).to_contain_text('9:16')
                expect(output).to_contain_text('IMAGE 3')
                expect(output).to_contain_text('Arabic (RTL)' if lang == 'ar' else 'Hebrew (RTL)')
                expect(output).not_to_contain_text('Space technology inspiration')
                capture(page, program + '-ai-prompt')
                page.locator('.spacetech-group-header a').filter(has_text='ملصق البحث' if lang == 'ar' else 'פוסטר חקר').click()
                page.wait_for_url(re.compile(r'/app/' + program + r'/\?'))
                expect(page.locator('#poster')).to_be_visible()
                if lang == 'ar':
                    page.locator('.spacetech-group-header').get_by_role('button', name='עברית').click()
                page.locator('[data-tab="content"]').click()
                expect(page.locator('#panel-ai-integration')).to_have_value(ai_example)
                print(f'PASS {program}: poster-linked AI visualization wizard ({lang})', flush=True)
            capture(page, program + '-student')
            if program == 'premium':
                context = page.context
                context._cancel_submission = True
                with page.expect_event('dialog', predicate=lambda dialog: 'עדיין ריקים' in dialog.message):
                    page.locator('#poster-submit').click()
                expect(page.locator('#poster-submit-status')).not_to_contain_text('נשלח בהצלחה')
                del context._cancel_submission
            page.locator('#poster-submit').click()
            expect(page.locator('#poster-submit-status')).to_contain_text('נשלח בהצלחה')
            with page.expect_response('**/rpc/central_poster_end_session') as logout:
                page.get_by_role('button', name='יציאה', exact=True).click()
            assert logout.value.status == 204
            expect(page.get_by_role('heading', name='כניסת קבוצה')).to_be_visible()
            if program == 'premium':
                expect(page.locator('#poster')).to_be_hidden()
                page.locator('#group-code').fill('999999')
                page.get_by_role('button', name='כניסה', exact=True).click()
                expect(page.locator('#poster')).to_be_hidden()
                expect(page.get_by_role('alert').filter(has_text='הקוד')).to_be_visible()
            print(f'PASS {program}: browser with real RPC, image upload, autosave, submission and logout')
            close_page(page)
        page = new_page(browser)
        page.goto('http://127.0.0.1:8056/app/spacetech/hub/?mode=cloud')
        page.locator('#group-code').fill(identities['legacy_group_code'])
        page.get_by_role('button', name='כניסה', exact=True).click()
        expect(page.get_by_role('heading', name='מרחב העבודה הקבוצתי')).to_be_visible()
        page.goto('http://127.0.0.1:8056/app/spacetech/?mode=cloud')
        expect(page.locator('#poster-project')).to_have_value('Legacy fixture')
        page.locator('#poster-project').fill('SpaceTech browser acceptance')
        expect(page.get_by_text('נשמר', exact=True)).to_be_visible()
        page.reload()
        expect(page.locator('#poster-project')).to_have_value('SpaceTech browser acceptance')
        capture(page, 'spacetech-student')
        print('PASS SpaceTech browser: legacy RPC, update and reload', flush=True)
        close_page(page)
        for role in ('instructor', 'activities_manager', 'admin'):
            page = new_page(browser)
            # The local bridge hands off a real GoTrue token from this run.
            # Application calls to Auth and PostgREST remain connected.
            page.route('**/poster-dashboard-login.js', lambda route: route.fulfill(
                content_type='text/javascript',
                body='export async function dashboardLogin(){return ' + json.dumps(identities[role]) + ';}'))
            registry_requests = []
            page.on('request', lambda request: registry_requests.append(request.url)
                    if request.url.endswith('/programs/registry.json') else None)
            page.goto('http://127.0.0.1:8056/app/?view=management')
            page.locator('#management-toggle').click()
            overview = page.locator('#management-overview')
            expect(overview.locator('[data-overview-filter="showAllClasses"]')).to_be_visible()
            expect(overview.locator('[data-overview-filter="showAllClasses"]')).to_have_attribute("aria-pressed", "true")
            expect(overview.locator('.mgmt-course[data-program="premium"]')).to_contain_text(
                '1 קבוצות' if role == 'activities_manager' else '2 קבוצות')
            expect(overview.locator('.mgmt-course[data-program="artificial-intelligence"]')).to_contain_text('1 קבוצות')
            expect(overview.locator('.mgmt-course[data-program="applied-ai"]')).to_contain_text('1 קבוצות')
            # All courses and groups start closed by default.
            expect(overview.locator('.mgmt-course.is-open')).to_have_count(0)
            expect(overview.locator('.mgmt-group')).to_have_count(0)
            assert len(registry_requests) == 1
            for width, size in ((1440,'desktop'), (820,'tablet'), (390,'phone')):
                page.set_viewport_size({'width':width,'height':900})
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                capture(page,role+'-'+size)
            page.set_viewport_size({'width':1440,'height':900})
            if role == 'activities_manager':
                for program, pid in identities['detail_ids'].items():
                    course = overview.locator(f'.mgmt-course[data-program="{program}"]')
                    course.locator('.mgmt-course-toggle').click()
                    course.locator('.mgmt-group-toggle').first.click()
                    details = course.locator(f'[data-poster-id="{pid}"] .poster-details')
                    details.locator(':scope > summary').click()
                    if program == 'applied-ai':
                        expect(details.locator('[data-field="posterName"]')).to_contain_text('Poster alpha')
                        expect(details.locator('[data-field="groupName"]')).to_contain_text('Group beta')
                        expect(details.locator('[data-field="poster-project"]')).to_contain_text(re.compile('First|Second'))
                    elif program == 'spacetech':
                        expect(details).to_contain_text('SpaceTech browser acceptance')
                    endpoint = '/poster-media?' if program == 'spacetech' else '/central-poster-media?'
                    with page.expect_response(lambda r: r.request.method == 'GET' and endpoint in r.url and pid in r.url) as read:
                        details.locator('[data-field="main"] button').click()
                    assert read.value.status == 200
                    expect(details.locator('[data-field="main"] img')).to_be_visible()
                    if program == 'biomimicry-elementary':
                        with page.expect_response(lambda r: r.request.method == 'GET' and 'project=1' in r.url) as product:
                            details.locator('[data-field="overview"] button').click()
                        assert product.value.status == 200
                        expect(details.locator('[data-field="overview"] img')).to_be_visible()
                    course.locator('.mgmt-course-toggle').click()
                    print('PASS manager detail and decoded media', program, flush=True)
            if role == 'instructor':
                expect(overview.locator('.mgmt-course-code-bar')).to_have_count(7)
                expect(page.locator('#management-codes-toggle')).to_be_hidden()
                expect(page.locator('#activity-archive-toggle')).to_be_hidden()
            else:
                expect(page.locator('#management-codes-toggle')).to_be_visible()
                page.locator('#management-codes-toggle').click()
                expect(page.locator('#management-codes .codes-table tbody tr').first).to_be_visible()
                page.locator('#management-codes-toggle').click()
                expect(overview).to_be_visible()
            if role == 'admin':
                expect(overview.locator('.mgmt-course')).to_have_count(7)
                rpc_requests = []
                page.on('request', lambda request: rpc_requests.append(request.url) if '/rest/v1/rpc/' in request.url else None)
                overview.locator('[data-overview-filter="status"]').select_option('submitted')
                expect(overview.locator('.mgmt-course[data-program="applied-ai"]')).to_be_visible()
                assert not rpc_requests, 'Local filters must not reload from Supabase'
                overview.locator('.mgmt-course[data-program="applied-ai"] .mgmt-course-toggle').click()
                expect(overview.locator('.mgmt-course[data-program="applied-ai"] .mgmt-group.is-open')).to_have_count(0)
                overview.locator('.mgmt-course[data-program="applied-ai"] .mgmt-group-toggle').first.click()
                with page.expect_popup() as opened:
                    overview.locator('.mgmt-course[data-program="applied-ai"]').get_by_role('button', name='צפייה', exact=True).first.click()
                expect(opened.value.locator('#poster')).to_be_visible(timeout=15000)
                opened.value.close()
                expect(page.locator('#activity-archive-toggle')).to_be_visible()
                overview.locator('[data-overview-filter="status"]').select_option('')
            else:
                expect(page.locator('#activity-archive-toggle')).to_be_hidden()
            applied_course = overview.locator('.mgmt-course[data-program="applied-ai"]')
            if not applied_course.evaluate('node => node.classList.contains("is-open")'):
                applied_course.locator('.mgmt-course-toggle').click()
            applied_group = applied_course.locator('.mgmt-group').first
            if not applied_group.evaluate('node => node.classList.contains("is-open")'):
                applied_group.locator('.mgmt-group-toggle').click()
            pdf_button = applied_course.get_by_role('button', name='PDF', exact=True).first
            with page.expect_popup() as printing:
                pdf_button.click()
            print_page = printing.value
            print_page.wait_for_function('window.printInvoked === true')
            assert not print_page.locator('html').evaluate(
                "node => node.classList.contains('poster-professional')")
            with fitz.open(stream=print_page.pdf(prefer_css_page_size=True), filetype='pdf') as pdf:
                assert len(pdf) == 1 and abs(pdf[0].rect.width * 25.4 / 72 - 210) < .35
            print_page.close()

            press = applied_course.get_by_role('button', name='PDF לבית דפוס – 50×70 ס״מ', exact=True)
            class_print = applied_course.get_by_role('button', name=re.compile(r'הפקת PDF כיתתי'))
            if role == 'instructor':
                expect(press).to_have_count(0)
                expect(class_print).to_have_count(0)
            else:
                expect(class_print.first).to_be_visible()
                expect(applied_course.locator('.mgmt-class-print-hint').first).to_contain_text('50×70')

                programs = ['applied-ai'] if role != 'admin' else [
                    'spacetech', 'premium', 'rokhim-olam', 'biomimicry-elementary',
                    'biomimicry-middle', 'artificial-intelligence', 'applied-ai',
                ]
                for program in programs:
                    course_node = overview.locator(f'.mgmt-course[data-program="{program}"]')
                    if not course_node.evaluate('node => node.classList.contains("is-open")'):
                        course_node.locator('.mgmt-course-toggle').click()
                    group_node = course_node.locator('.mgmt-group').filter(has_text='פוסטרים').first
                    if not group_node.evaluate('node => node.classList.contains("is-open")'):
                        group_node.locator('.mgmt-group-toggle').click()
                    with page.expect_popup() as printing:
                        course_node.get_by_role('button', name='PDF לבית דפוס – 50×70 ס״מ', exact=True).first.click()
                    print_page = printing.value
                    print_page.wait_for_function(
                        "['ready','failed','overflow'].includes(window.professionalPdfStatus)",
                        timeout=120000,
                    )
                    status = print_page.evaluate('window.professionalPdfStatus')
                    assert status == 'ready', (
                        role, program, status,
                        print_page.evaluate('({title: document.title, hasBytes: Boolean(window.professionalPdfBytes), error: window.professionalPdfError || null, bg: document.getElementById("approved-bg-image")?.naturalWidth || 0})'),
                    )
                    assert not print_page.locator('html').evaluate(
                        "node => node.classList.contains('poster-professional')")
                    assert print_page.evaluate('window.printInvoked !== true')
                    large = base64.b64decode(print_page.evaluate("""() => {
                        const bytes = window.professionalPdfBytes;
                        const chunks = [];
                        for (let offset = 0; offset < bytes.length; offset += 16384) {
                            chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)));
                        }
                        return btoa(chunks.join(''));
                    }"""))
                    with fitz.open(stream=large, filetype='pdf') as pdf:
                        assert len(pdf) == 1
                        assert abs(pdf[0].rect.width * 25.4 / 72 - 500) < .01
                        assert abs(pdf[0].rect.height * 25.4 / 72 - 700) < .01
                    print_page.close()
                    print(f'PASS browser press PDF: {role} / {program}', flush=True)
            print(f'PASS connected management browser: {role}', flush=True)
            close_page(page)
        gateway = browser.new_context()
        body = {'program': 'applied-ai', 'language': 'he', 'posterId': identities['detail_ids']['applied-ai']}
        headers = {'Origin': 'http://127.0.0.1:8056'}
        for role, status in ((None, 401), ('instructor', 403)):
            access = {**headers, 'Authorization': 'Bearer ' + identities[role]} if role else headers
            response = gateway.request.post(runtime['posterPrintUrl'], data=body, headers=access)
            assert response.status == status
            assert response.json()['code'] == ('session_invalid' if role is None else 'access_denied')
        for program in ('applied-ai', 'spacetech'):
            body.update(program=program, posterId=identities['detail_ids'][program])
            response = gateway.request.post(runtime['posterPrintUrl'], data=body, timeout=60000,
                headers={**headers, 'Authorization': 'Bearer ' + identities['admin']})
            assert response.status == 200, (program, response.status)
            assert response.headers['content-type'] == 'application/pdf'
            with fitz.open(stream=response.body(), filetype='pdf') as pdf:
                assert len(pdf) == 1
                assert abs(pdf[0].rect.width * 25.4 / 72 - 500) < .01
                assert abs(pdf[0].rect.height * 25.4 / 72 - 700) < .01
            print(f'PASS direct PDF gateway: {program} professional PDF', flush=True)
        gateway.close()
        browser.close()


if __name__ == '__main__':
    main()
