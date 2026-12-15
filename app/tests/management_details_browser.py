"""Replay isolated RPC results through the real course picker in Chromium."""
import base64
import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from management_navigation_browser import open_management

rows = json.loads(Path(sys.argv[1]).read_text())
registry = json.loads((Path(__file__).parents[1] / 'programs/registry.json').read_text())
# Exercise the unpublished profile only in this intercepted, synthetic registry.
registry['portzot-derech']['centralCloudEnabled'] = True
pixel = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')


def reply(route):
    data = route.request.post_data_json
    program = data['p'].get('program', 'spacetech')
    row = rows[program][revision]
    if data['p_action'] == 'manage':
        result = {'activities': [row['activity']]}
    else:
        assert data['p_action'] == 'load' and data['p']['id'] == row['loaded']['id']
        result = row['loaded']
    route.fulfill(json=result)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    ctx, page, errors = open_management(browser, 'instructor', 'he', (1280, 900))
    page.route('**/programs/registry.json', lambda route: route.fulfill(json=registry))
    page.route('**/rest/v1/rpc/*poster', reply)
    page.route('**/functions/v1/*poster-media?*', lambda route: route.fulfill(body=pixel, content_type='image/png'))
    def catalog(route):
        assert route.request.headers['accept-profile'] == 'portzot'
        assert 'is_active=eq.true' in route.request.url
        route.fulfill(json=[{'id':'project_name', 'label':'current pitch', 'order_index':2},
                            {'id':'problem', 'label':'first pitch', 'order_index':1}])
    page.route('**/rest/v1/pitch_questions?*', catalog)
    page.set_default_timeout(4000)
    for revision in range(2):
        page.reload()
        page.locator('#management-toggle').click()
        for program, rounds in rows.items():
            course = page.locator(f'.mgmt-course[data-program="{program}"]')
            for selector in ['.mgmt-course-toggle', '.mgmt-group-toggle']:
                toggle = course.locator(selector)
                if toggle.get_attribute('aria-expanded') != 'true':
                    toggle.click()
            panel = course.locator('.poster-details')
            panel.locator(':scope > summary').click()
            expect(panel.locator('[data-field="revision"]').first).to_contain_text(str(revision+1), timeout=5000)
            state = rounds[revision]['loaded']['state']
            actual = panel.locator('[data-field]').evaluate_all(
                'nodes => Object.fromEntries(nodes.map(n=>[n.dataset.field,n.children[1]?.textContent]))')
            for key, value in state['values'].items():
                if key.startswith('student'):
                    assert value in actual['participants']
                elif key != 'poster-students':
                    assert actual.get(key) == value, (program, key)
            assert actual['participants'] == rounds[revision]['activity']['posters'][0]['participants']
            assert not panel.locator('b').count()
            panel.locator('[data-field="main"] button').click()
            expect(panel.locator('img')).to_be_visible()
            # Reopen without navigation after a later module revision.
            panel.locator(':scope > summary').click()
            expect(panel.locator('[data-field]')).to_have_count(0)
            state['modules'] = {
                'research': {'state': {'answers': {'1': ['choice-A', 'choice-B']}}},
                'pitch': {'sections': {'project_name': 'pitch-entry'}},
                'prompt': {'state': {'values': {'name': 'prompt-entry'}, 'images': {'overview': 'a'*64}}},
                'product': {'state': {'name': 'product-entry', 'parts': [{'role': 'nested-entry'}]}},
                'presentation': {'state': {'notes': {'intro': 'slide-entry'}}},
            }
            if program == 'portzot-derech':
                state['values']['productType'] = 'website'
                state['questions_config'] = [['description','school description',10], {'id':'problem','label':'school problem'}]
                state['modules']['pitch']['sections']['problem'] = 'saved answer'
                if revision:
                    state['pitch_questions'] = [{'id':'project_name','label':'saved pitch','order_index':2},
                                                {'id':'problem','label':'first pitch','order_index':1}]
            if program == 'rokhim-olam':
                state['values']['project'] = state['values'].pop('poster-project')
            state['biomimicryReview'] = {'improvements': 'review-entry'}
            panel.locator(':scope > summary').click()
            for marker in ['choice-A', 'choice-B', 'pitch-entry', 'prompt-entry', 'product-entry',
                           'nested-entry', 'slide-entry', 'review-entry']:
                expect(panel).to_contain_text(marker)
            if program == 'portzot-derech':
                expect(panel).to_contain_text('מה המשתמש עושה באתר? 1')
                expect(panel).to_contain_text('school description')
                expect(panel).to_contain_text('school problem')
                text = panel.inner_text()
                assert text.index('first pitch') < text.index('saved pitch' if revision else 'current pitch')
            if program == 'rokhim-olam':
                expect(panel.locator('[data-field="project"]')).to_contain_text('poster-project')
            if program == 'biomimicry-elementary':
                panel.locator('[data-field="overview"] button').click()
                expect(panel.locator('img')).to_be_visible()
                expect(panel).to_contain_text('اسم المنتج' if revision else 'שם המוצר')
            print(program, revision + 1, flush=True)
    assert not errors, errors
    browser.close()
