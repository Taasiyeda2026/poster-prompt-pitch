"""Browser test against a disposable SQL fixture, with synthetic HTTP/Auth/Storage."""
import argparse
import json
import re
import subprocess
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


USERS = {
    'fixture-instructor': '00000000-0000-0000-0000-000000000101',
    'fixture-admin': '00000000-0000-0000-0000-000000000104',
}
RPCS = {'central_poster', 'central_poster_school_logo'}


def database(container, rpc, body, identity):
    assert rpc in RPCS
    def literal(value):
        return "'" + value.replace("'", "''") + "'"
    query = (f"begin; set local role {'authenticated' if identity else 'anon'}; "
             f"set local request.jwt.claim.sub={literal(identity or '')}; "
             f"select public.{rpc}({literal(body['p_action'])}, {literal(json.dumps(body['p']))}::jsonb); commit;")
    output = subprocess.check_output(
        ['docker', 'exec', '-i', container, 'psql', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres'],
        input=query, text=True,
    )
    return json.loads(output)


def wire_fixture(context, base, container):
    def route_fixture(route):
        request = route.request
        url = urlsplit(request.url)
        if url.path == '/app/cloud-runtime.json':
            route.fulfill(json={'url': base + '/fixture', 'dashboardBridge': base + '/fixture/bridge',
                                'publishableKey': 'synthetic-public-key'})
            return
        if url.path == '/fixture/bridge':
            route.fulfill(content_type='text/html', body="""<!doctype html><script type="module">
              import { handoffPosterSession } from '/docs/integration/dashboard-bridge.mjs';
              const id = '00000000-0000-0000-0000-000000000101';
              await handoffPosterSession({
                supabase: {
                  auth: { getUser: async () => ({ data: { user: { id } } }) },
                  rpc: async () => ({ data: [{ auth_user_id: id, is_active: true }] }),
                },
                verifiedSession: async () => ({ access_token: 'fixture-instructor' }),
                posterOrigin: location.origin,
                allowedPaths: new Set(['/app/spacetech/', '/app/premium/']),
              });
            </script>""")
            return
        identity = USERS.get(request.headers.get('authorization', '').removeprefix('Bearer '))
        if url.path == '/fixture/auth/v1/user':
            route.fulfill(status=200 if identity else 401, json={'id': identity})
        elif url.path.endswith('/rpc/get_current_app_user'):
            route.fulfill(json={'auth_user_id': identity, 'role': 'instructor', 'is_active': True})
        elif url.path.endswith('/rpc/central_poster_end_session'):
            params = request.post_data_json
            assert params['program_slug'] in ('spacetech', 'premium')
            assert re.fullmatch(r'[a-f0-9-]{36}', params['poster_id'])
            assert re.fullmatch(r'[a-f0-9]{64}', params['session_token'])
            subprocess.run(['docker','exec','-i',container,'psql','-qAt','-v','ON_ERROR_STOP=1','-U','postgres'],
                input=("set role anon; select public.central_poster_end_session("
                       + ','.join("'" + params[key] + "'" for key in ('program_slug','poster_id','session_token'))
                       + ');'), text=True, capture_output=True, check=True)
            route.fulfill(json=None, body='null', content_type='application/json')
        elif url.path.rsplit('/', 1)[-1] in RPCS:
            rpc = url.path.rsplit('/', 1)[-1]
            route.fulfill(json=database(container, rpc, request.post_data_json, identity))
        else:
            route.fulfill(status=404)

    context.route('**/app/cloud-runtime.json', route_fixture)
    context.route('**/fixture/**', route_fixture)


def enter(context, url, button):
    page = context.new_page()
    page.goto(url)
    page.get_by_role('button', name=button, exact=True).click()
    return page


def use_code(page, value, action='המשך'):
    page.locator('#poster-access-content input').fill(value)
    page.get_by_role('button', name=action, exact=True).click()


def run(context, base, program):
    url = f'{base}/app/{program}/?mode=cloud'
    management = enter(context, url, 'כניסת מדריכים')
    management.get_by_role('button', name='התחברות דרך הדשבורד').click()
    expect(management.get_by_role('heading', name='ניהול הפוסטרים שלי')).to_be_visible()
    activities = management.locator('[data-activity-id]').evaluate_all('(els) => els.map(el => el.dataset.activityId)')
    assert sorted(activities) == (['premium-52279', 'premium-960'] if program == 'premium' else ['space'])
    # The RPC allocates the same code for the authenticated instructor; the UI displays it.
    text = management.locator('#poster-access-content').inner_text()
    instructor_code = re.search(r'(?<!\d)\d{4}(?!\d)', text).group()
    student = enter(context, url, 'יצירת פוסטר חדש')
    use_code(student, instructor_code)
    student.locator('#poster-access-content select').select_option(activities[0])
    student.get_by_role('button', name='יצירת פוסטר', exact=True).click()
    expect(student.locator('#poster')).to_be_visible()
    group_code = re.search(r'\d{6}', student.locator('[data-poster-code]').inner_text()).group()
    student.locator('[data-tab="content"]').click()
    student.locator('#panel-poster-project').fill('פוסטר סינתטי')
    expect(student.locator('.poster-cloud-toolbar [role=status]')).to_have_text('נשמר')
    stale = enter(context, url, 'המשך עבודה על פוסטר')
    use_code(stale, group_code)
    stale.locator('[data-tab="content"]').click()
    expect(stale.locator('#panel-poster-project')).to_have_value('פוסטר סינתטי')
    student.locator('#panel-poster-project').fill('גרסת ענן חדשה')
    expect(student.locator('.poster-cloud-toolbar [role=status]')).to_have_text('נשמר')
    stale.locator('#panel-poster-project').fill('טיוטה עם התנגשות')
    expect(stale.locator('.poster-cloud-toolbar [role=status]')).to_contain_text('גרסה חדשה בענן')
    student.locator('#poster-submit').click()
    expect(student.locator('#poster-submit-status')).to_contain_text('נשלח בהצלחה')
    wrong_program = 'premium' if program == 'spacetech' else 'spacetech'
    denied = enter(context, f'{base}/app/{wrong_program}/?mode=cloud', 'המשך עבודה על פוסטר')
    use_code(denied, group_code)
    expect(denied.locator('#poster-access-status')).to_contain_text('הקוד לא נמצא')
    private_db_exists = stale.evaluate("async () => (await indexedDB.databases()).some(db => db.name === 'taasiyeda-central-poster-pilot')")
    assert not private_db_exists, 'cloud draft was persisted'
    with stale.expect_response('**/rpc/central_poster_end_session') as logout:
        stale.get_by_role('button',name='יציאה',exact=True).click()
    assert logout.value.ok
    expect(stale.get_by_role('button',name='המשך עבודה על פוסטר')).to_be_visible()
    print(f'PASS {program}: Dashboard handoff, activity scope, create, autosave, resume, conflict, submit, foreign code denial, logout and memory-only drafts', flush=True)
    for page in (management, student, stale, denied):
        page.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', default='http://127.0.0.1:8055')
    parser.add_argument('--container', required=True)
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path='/usr/bin/chromium')
        context = browser.new_context(service_workers='block', viewport={'width': 1440, 'height': 1050})
        wire_fixture(context, args.base, args.container)
        for program in ('spacetech', 'premium'):
            run(context, args.base, program)
        browser.close()


if __name__ == '__main__':
    main()
