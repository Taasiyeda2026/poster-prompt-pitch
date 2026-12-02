"""Smoke-test the student browser path against the disposable local Supabase stack."""
import io
import json
import os
from pathlib import Path

import fitz

from PIL import Image
from playwright.sync_api import expect, sync_playwright


def main():
    identities = json.loads(Path('/tmp/poster-phase3-stack/fixture-roles.json').read_text())
    code = identities['instructor_code']
    assert len(code) == 4 and code.isdecimal()
    image = io.BytesIO()
    Image.new('RGB', (12, 12), '#1c4164').save(image, 'PNG')
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or '/usr/bin/chromium')
        for program, activity in [
            ('premium', 'premium-52279'), ('rokhim-olam', 'qa-ro'),
            ('biomimicry-elementary', 'qa-be'), ('biomimicry-middle', 'qa-bm'),
        ]:
            print(f'Testing browser profile: {program}', flush=True)
            page = browser.new_page(service_workers='block')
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
            page.locator('#panel-poster-project').fill('דפדפן מול סביבת בדיקות מבודדת')
            page.locator('#img-main-file').set_input_files(
                {'name': 'test.png', 'mimeType': 'image/png', 'buffer': image.getvalue()})
            expect(page.locator('.poster-cloud-toolbar [role=status]')).to_have_text('נשמר', timeout=10000)
            page.reload()
            page.locator('[data-tab="content"]').click()
            expect(page.locator('#panel-poster-project')).to_have_value('דפדפן מול סביבת בדיקות מבודדת')
            page.evaluate("window.print=()=>window.acceptancePrinted=true")
            page.locator('#poster-pdf').click()
            page.wait_for_function('window.acceptancePrinted === true')
            with fitz.open(stream=page.pdf(prefer_css_page_size=True, print_background=True), filetype='pdf') as pdf:
                assert len(pdf) == 1
                assert abs(pdf[0].rect.width - 595) < 3 and abs(pdf[0].rect.height - 842) < 3
            page.locator('#poster-submit').click()
            expect(page.locator('#poster-submit-status')).to_contain_text('נשלח בהצלחה')
            with page.expect_response('**/rpc/central_poster_end_session') as logout:
                page.get_by_role('button', name='יציאה', exact=True).click()
            assert logout.value.status == 204
            expect(page.get_by_role('heading', name='כניסת קבוצה')).to_be_visible()
            print(f'PASS {program}: browser with real RPC, image upload, autosave, submission and logout')
            page.close()
        page = browser.new_page(service_workers='block')
        page.goto('http://127.0.0.1:8056/app/spacetech/hub/?mode=cloud')
        page.locator('#group-code').fill(identities['legacy_group_code'])
        page.get_by_role('button', name='כניסה', exact=True).click()
        expect(page.get_by_text('קוד: ' + identities['legacy_group_code'], exact=True)).to_be_visible()
        page.goto('http://127.0.0.1:8056/app/spacetech/?mode=cloud')
        expect(page.locator('#poster-project')).to_have_value('Legacy fixture')
        page.locator('#poster-project').fill('SpaceTech browser acceptance')
        expect(page.get_by_text('נשמר', exact=True)).to_be_visible()
        page.reload()
        expect(page.locator('#poster-project')).to_have_value('SpaceTech browser acceptance')
        print('PASS SpaceTech browser: legacy RPC, update and reload', flush=True)
        page.close()
        for role in ('instructor', 'activities_manager', 'admin'):
            page = browser.new_page(service_workers='block')
            # The local bridge hands off a real GoTrue token from this run.
            # Application calls to Auth and PostgREST remain connected.
            page.route('**/poster-dashboard-login.js', lambda route: route.fulfill(
                content_type='text/javascript',
                body='export async function dashboardLogin(){return ' + json.dumps(identities[role]) + ';}'))
            page.goto('http://127.0.0.1:8056/app/?view=management')
            page.locator('#management-toggle').click()
            expect(page.locator('#management-courses [data-program=premium]')).to_contain_text(
                '1 פעילויות' if role == 'activities_manager' else '2 פעילויות')
            if role == 'admin':
                expect(page.locator('#activity-archive-toggle')).to_be_visible()
            else:
                expect(page.locator('#activity-archive-toggle')).to_be_hidden()
            print(f'PASS connected management browser: {role}', flush=True)
            page.close()
        browser.close()


if __name__ == '__main__':
    main()
