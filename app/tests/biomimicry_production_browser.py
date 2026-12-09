"""Exercise the production flow with the dedicated synthetic pilot group."""

import os
import re

from playwright.sync_api import expect, sync_playwright

from biomimicry_production_preflight import CATALOG, POSTER
import biomimicry_workspace_browser as workspace

workspace.base = POSTER.removesuffix('/app/')


def pilot_routes(context):
    # Expose the published code only in this browser while both public flags are off.
    def catalog_flag(route):
        response = route.fetch()
        source = response.text()
        patched, count = re.subn(r'\benabled:\s*false\b', 'enabled: true', source)
        assert count == 1
        route.fulfill(response=response, body=patched)

    def poster_flag(route):
        response = route.fetch()
        profile = response.json()
        assert profile['projectWorkspace']['enabled'] is False
        profile['projectWorkspace']['enabled'] = True
        route.fulfill(response=response, json=profile)

    context.route(CATALOG + 'js/core/research-config.js*', catalog_flag)
    context.route(POSTER + 'programs/biomimicry-elementary.json*', poster_flag)


def open_research(page, code):
    page.goto(CATALOG + 'organism.html?id=frog')
    expect(page.locator('.org-name')).to_be_visible()
    page.get_by_role('link', name='שאלות חקר').click()
    page.locator('input[name="code"]').fill(code)
    def is_resume(response):
        return (response.url.endswith('/rest/v1/rpc/central_poster')
                and response.request.method == 'POST'
                and response.request.post_data_json.get('p_action') == 'resume')

    with page.expect_response(is_resume) as resume:
        page.locator('button[type="submit"]').click()
    assert resume.value.json().get('id') == os.environ['BIOMIMICRY_PILOT_ID'], 'Unexpected pilot group'
    expect(page.locator('[data-questions]')).to_be_visible()
    expect(page.locator('.research-step')).to_have_count(8)


def pilot(page, code):
    open_research(page, code)
    expect(page.locator('select[name="organism"]')).to_have_value('frog')
    page.locator('textarea[name="reason"]').fill('בדיקת חקר סינתטית בייצור')
    page.locator('select[name="system"]').select_option('movement')
    page.get_by_role('button', name='הוספת תחום').click()
    page.locator('select[name="area"]').select_option('transportation')
    page.locator('textarea[name="idea"]').fill('יציבות ברכב')
    page.locator('select[name="selectedIdea"]').select_option(label='יציבות ברכב')
    expect(page.locator('.research-status [role=status]')).to_have_text('נשמר בענן')
    page.reload()
    expect(page.locator('textarea[name="reason"]')).to_have_value('בדיקת חקר סינתטית בייצור')
    page.locator('[data-next]').click()
    expect(page).to_have_url(re.compile(re.escape(POSTER) + r'biomimicry-elementary/hub/\?.*open=product'))
    expect(page.locator('#group-code')).to_be_visible()
    print('PASS published research, existing group code, cloud restore and cross-site handoff', flush=True)

    workspace.product_check(page, code)
    workspace.poster_handoff_check(page)
    workspace.approved_sources_check(page)
    print('PASS product definition, three private images, refinement and history, existing poster and bilingual speech')


def active(page, code):
    open_research(page, code)
    expect(page.locator('textarea[name="reason"]')).to_have_value('בדיקת חקר סינתטית בייצור')
    page.locator('[data-next]').click()
    page.locator('#group-code').fill(code)
    page.locator('button[type="submit"]').click()
    expect(page.locator('textarea[name="problem"]')).to_have_value('حل مشكلة حقيقية')
    page.goto(POSTER + 'biomimicry-elementary/prompt/?mode=cloud&lang=ar')
    expect(page.locator('img.bio-render-image')).to_have_count(3)
    page.goto(POSTER + 'biomimicry-elementary/?mode=cloud&lang=he')
    expect(page.locator('#poster-project')).to_have_value('קבוצת בדיקה')
    expect(page.locator('#img-main')).to_have_class(re.compile('show'))
    page.goto(POSTER + 'biomimicry-elementary/pitch/?mode=cloud&lang=he')
    expect(page.locator('.module-card textarea').first).to_have_value('שלום לכיתה,')
    print('PASS public flags enabled and the pilot work restores through every published step')


if __name__ == '__main__':
    code = os.environ['BIOMIMICRY_PILOT_CODE']
    assert re.fullmatch(r'[1-9][0-9]{5}', code), 'Dedicated pilot code is missing'
    assert re.fullmatch(r'[a-f0-9-]{36}', os.environ['BIOMIMICRY_PILOT_ID']), 'Dedicated pilot ID is missing'
    phase = os.environ['BIOMIMICRY_PHASE']
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'])
        context = browser.new_context(viewport={'width': 1280, 'height': 900}, service_workers='block')
        if phase == 'pilot':
            pilot_routes(context)
        page = context.new_page()
        page.set_default_timeout(15000)
        expect.set_options(timeout=15000)
        (pilot if phase == 'pilot' else active)(page, code)
