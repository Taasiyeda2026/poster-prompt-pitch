"""Smoke-test the student browser path against the disposable local Supabase stack."""
import io
import subprocess

from PIL import Image
from playwright.sync_api import expect, sync_playwright


def main():
    code = subprocess.check_output(
        ['docker', 'exec', 'poster3-db', 'psql', '-qAt', '-U', 'postgres', '-c',
         """select c.code from central_poster_private.instructor_codes c
            join public.users u on u.user_id=c.user_id where u.is_active order by c.code limit 1"""],
        text=True,
    ).strip()
    assert len(code) == 4 and code.isdecimal()
    image = io.BytesIO()
    Image.new('RGB', (12, 12), '#1c4164').save(image, 'PNG')
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path='/usr/bin/chromium')
        for program, activity in [('spacetech', 'space'), ('premium', 'premium-52279')]:
            page = browser.new_page(service_workers='block')
            page.goto(f'http://127.0.0.1:8056/app/{program}/?mode=cloud')
            page.get_by_role('button', name='יצירת פוסטר חדש').click()
            page.locator('#poster-access-content input').fill(code)
            page.get_by_role('button', name='המשך', exact=True).click()
            page.locator('#poster-access-content select').select_option(activity)
            page.get_by_role('button', name='יצירת פוסטר', exact=True).click()
            expect(page.locator('#tab-students')).to_be_visible()
            page.locator('[data-tab="content"]').click()
            page.locator('#panel-poster-project').fill('דפדפן מול סביבת בדיקות מבודדת')
            page.locator('#img-main-file').set_input_files(
                {'name': 'test.png', 'mimeType': 'image/png', 'buffer': image.getvalue()})
            expect(page.locator('.poster-cloud-toolbar [role=status]')).to_have_text('נשמר', timeout=10000)
            page.locator('#poster-submit').click()
            expect(page.locator('#poster-submit-status')).to_contain_text('נשלח בהצלחה')
            with page.expect_response('**/rpc/central_poster_end_session') as logout:
                page.get_by_role('button', name='יציאה', exact=True).click()
            assert logout.value.status == 204
            expect(page.get_by_role('button', name='המשך עבודה על פוסטר')).to_be_visible()
            print(f'PASS {program}: browser with real RPC, image upload, autosave, submission and logout')
            page.close()


if __name__ == '__main__':
    main()
