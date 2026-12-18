"""Run with a loopback pilot server, Playwright and PyMuPDF installed."""
import argparse
from io import BytesIO
from pathlib import Path

import fitz
from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright
from poster_roundtrip_browser import run as check_spacetech_roundtrip


GEOMETRY = """() => {
  const poster = document.querySelector('#poster').getBoundingClientRect();
  const elements = [...document.querySelectorAll('#poster .box,#main-image-box,#img-pair')];
  const boxes = elements.map(el => [el.id, el.getBoundingClientRect()]);
  const problems = [];
  for (const [index, [id, a]] of boxes.entries()) {
    if (a.left < poster.left - 1 || a.right > poster.right + 1 ||
        a.top < poster.top - 1 || a.bottom > poster.bottom + 1) problems.push(id + ': bounds');
    for (const [other, b] of boxes.slice(index + 1)) {
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) problems.push(id + '/' + other);
    }
  }
  for (const el of document.querySelectorAll('#poster .box textarea:not([hidden]), #poster .numbered-answer')) {
    if (el.clientHeight && el.scrollHeight > el.clientHeight + 2) problems.push(el.id + ': overflow');
  }
  return problems;
}"""


def open_editor(page, base, program, lang=None):
    page.goto(f'{base}/app/{program}/' + (f'?lang={lang}' if lang else ''))
    expect(page.locator('html')).to_have_attribute('data-ready', 'true', timeout=10000)
    page.evaluate('async () => { await document.fonts.ready; await backgroundReady; }')


def fill_example(page, title, arabic=False):
    short = 'نموذج تجريبي لفحص التصميم' if arabic else 'הדגמה סינתטית של רעיון למוצר'
    page.locator('#panel-poster-project').fill(title)
    page.locator('#panel-short-desc').fill(short)
    identity_tab = page.locator('#tab-students #panel-poster-class').count()
    if identity_tab:
        page.locator('[data-tab=students]').click()
    page.locator('#panel-poster-class').fill('א1')
    page.locator('#panel-poster-school').fill('بيئة اختبار' if arabic else 'סביבת בדיקות')
    if identity_tab:
        page.locator('[data-tab=content]').click()
    for field in ('problem', 'target', 'question', 'research1', 'research2', 'findings1', 'findings2',
                  'findings3', 'findings', 'requirements1', 'requirements2', 'requirements3',
                  'solution', 'use1', 'use2', 'use3', 'feedback', 'improvement', 'value', 'slogan'):
        control = page.locator('#panel-' + field)
        if control.count():
            control.fill(short)


def check_compact_rows(page):
    rows = page.evaluate("""() => ['c-solution','c-problem','c-use','c-target']
      .map(id => { const box = document.getElementById(id); return [box.offsetTop, box.offsetHeight] })""")
    first_left, first_right, second_left, second_right = rows
    assert first_left == first_right and second_left == second_right, rows
    originals = page.evaluate("""() => ['c-solution', 'c-use']
      .map(id => posterProfile.boxes.find(box => box.id === id).height)""")
    assert [first_left[1], second_left[1]] == [round(height * .88) for height in originals]
    assert second_left[0] - sum(first_left) == 12



def check_centered_stack(page, product):
    ids = {
        'app': ['c-question', 'c-findings', 'c-requirements'],
        'web': ['c-findings', 'c-requirements'],
    }.get(product, ['c-research', 'c-findings', 'c-requirements'])
    gaps = page.evaluate("""ids => {
      const dimensions = id => {
        const box = document.getElementById(id);
        return [parseFloat(box.style.top), parseFloat(box.style.height)];
      };
      const [imageY, imageHeight] = dimensions('img-pair');
      const [sloganY] = dimensions('c-slogan');
      const rows = ids.map(dimensions);
      const original = ids.map(id => posterProfile.boxes.find(box => box.id === id).height);
      return {
        original, heights: rows.map(([, height]) => height),
        outer: [rows[0][0] - imageY - imageHeight, sloganY - 18 - rows.at(-1)[0] - rows.at(-1)[1]],
        inner: rows.slice(1).map(([y], index) => y - rows[index][0] - rows[index][1])
      };
    }""", ids)
    assert gaps['heights'] == gaps['original'], gaps
    assert min(gaps['outer']) > 0 and abs(gaps['outer'][0] - gaps['outer'][1]) < .02, gaps
    spare = sum(gaps['outer']) + sum(gaps['inner'])
    expected = (min(27, (spare - 2 * min(6, spare / 4)) / 2) if len(ids) == 3
                else min(12, spare / 3))
    assert expected > 0 and all(abs(gap - expected) < .02 for gap in gaps['inner']), gaps


def check_matrix_pdf(page, output):
    page.evaluate('window.print = () => { window.pilotPrintCalled = true; }')
    page.locator('#poster-pdf').click()
    page.wait_for_function('window.pilotPrintCalled === true', timeout=5000)
    page.evaluate('window.pilotPrintCalled = false')
    page.pdf(path=output, prefer_css_page_size=True, print_background=True)
    with fitz.open(output) as document:
        assert len(document) == 1 and len(document[0].get_text().strip()) > 100
        assert abs(document[0].rect.width - 595.28) < 2 and abs(document[0].rect.height - 841.89) < 2


def test_program(page, base, program, output):
    arabic = program == 'premium'
    open_editor(page, base, program)
    assert page.locator('#panel-problem').get_attribute('maxlength') == ('100' if arabic else '85')
    assert page.locator('#findings .na-line').count() == (0 if arabic else 3)
    assert page.locator('#approved-bg-image').evaluate('(el) => el.naturalWidth') > 0
    expect(page.locator('#poster-editor-language')).to_have_css('min-height', '44px')
    assert page.evaluate("posterProfile.activityMappingExample.gefenNumbers") == (
        ['960', '52279'] if arabic else ['57651'])
    for lang in ('he', 'ar'):
        if page.locator('html').get_attribute('lang') != lang:
            page.locator('#poster-editor-language').click()
        expect(page.locator('html')).to_have_attribute('lang', lang)
        if lang == 'ar':
            assert page.locator('label[for="panel-poster-project"]').inner_text() != (
                'שם המיזם' if arabic else '1. שם הפתרון שלנו?')
        fill_example(page, 'نموذج تجريبي' if lang == 'ar' else 'פוסטר לבדיקת המנוע', lang == 'ar')
        long_text = ('نموذج تجربة ' if lang == 'ar' else 'דוגמה סינתטית ') * 20
        for field in page.locator('#fill-list textarea[maxlength]').all():
            length = int(field.get_attribute('maxlength'))
            field.fill(long_text[:length])
        for product in ('physical', 'smart', 'app', 'web', 'digital'):
            page.locator('#panel-solution-type').select_option(product)
            assert page.locator('#image-box-2').is_visible() == (product != 'web')
            issues = page.evaluate(GEOMETRY)
            assert not issues, (program, lang, product, issues)
            if product == 'app':
                check_compact_rows(page)
            check_centered_stack(page, product)
            check_matrix_pdf(page, output / f'{program}-{lang}-{product}.pdf')
    if not arabic:
        page.locator('#poster-editor-language').click()
    title = 'نموذج تجريبي' if arabic else 'פוסטר לבדיקת המנוע'
    fill_example(page, title, arabic)
    page.locator('#panel-solution-type').select_option('app' if arabic else 'physical')
    # Three locally generated schematics exercise the same image pipeline and PDF.
    colors = ('#2080a9', '#3c8b9e', '#6170ae') if arabic else ('#437ab5', '#33929e', '#8562a6')
    for slot, color in zip(('main', '1', '2'), colors):
        image = Image.new('RGB', (300, 420) if arabic else (300, 300), color)
        draw = ImageDraw.Draw(image)
        width, height = image.size
        draw.rounded_rectangle((36, 32, width-36, height-32), 20, fill='#18324e', outline='#eaf7ff', width=4)
        draw.ellipse((96, height//2-54, 204, height//2+54), outline='#aedaff', width=5)
        draw.line((70, height//2, 230, height//2), fill='#f5eaff', width=4)
        buffer = BytesIO()
        image.save(buffer, format='PNG')
        page.locator(f'#img-{slot}-file').set_input_files(
            {'name': 'synthetic.png', 'mimeType': 'image/png', 'buffer': buffer.getvalue()})
        page.wait_for_function('(id) => document.getElementById(id).naturalWidth > 0', arg=f'img-{slot}')
    page.locator('[data-tab="design"]').click()
    first = page.locator('#approved-bg-image').get_attribute('src')
    page.locator('#poster-background-gallery button').nth(1).click()
    assert page.evaluate('async () => await backgroundReady')
    selected = page.locator('#approved-bg-image').get_attribute('src')
    assert selected != first
    page.locator('#border-color').evaluate("(el) => { el.value = '#d590de'; el.dispatchEvent(new Event('input', {bubbles:true})); }")
    page.locator('[data-tab="content"]').click()
    page.locator('#poster-submit').click()
    expect(page.locator('#poster-submit-status')).to_have_text(
        'حُفظت المسودة محليًا' if arabic else 'הטיוטה נשמרה בדפדפן')
    page.reload()
    expect(page.locator('html')).to_have_attribute('data-ready', 'true')
    assert page.locator('#panel-poster-project').input_value() == title
    assert page.locator('#border-color').input_value() == '#d590de'
    assert page.locator('#approved-bg-image').get_attribute('src') == selected
    assert page.locator('#panel-solution-type').input_value() == ('app' if arabic else 'physical')
    page.evaluate('async () => { await document.fonts.ready; await backgroundReady; }')
    assert page.locator('#img-main').evaluate('(image) => image.naturalWidth') > 0
    page.evaluate('window.scrollTo(0, 0)')
    page.screenshot(path=output / f'{program}-editor.png')
    page.evaluate('window.print = () => { window.pilotPrintCalled = true; }')
    page.locator('#poster-pdf').click()
    page.wait_for_function('window.pilotPrintCalled === true')
    pdf = output / f'{program}.pdf'
    page.pdf(path=pdf, prefer_css_page_size=True, print_background=True)
    with fitz.open(pdf) as document:
        assert len(document) == 1
        sheet = document[0]
        assert abs(sheet.rect.width - 595.28) < 2 and abs(sheet.rect.height - 841.89) < 2
        assert len(sheet.get_text().strip()) > 100
        assert sheet.get_images()
        sheet.get_pixmap(matrix=fitz.Matrix(1.33, 1.33)).save(output / f'{program}.png')
    print(program, 'HE/AR × five product types, layout, independent background/theme, draft, and one-page A4 PDFs for all combinations passed', flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', default='http://127.0.0.1:8050')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--chromium', default='/usr/bin/chromium')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium)
        page = browser.new_page(viewport={'width': 1440, 'height': 1050})
        errors, outsiders = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: outsiders.append(request.url)
                if not request.url.startswith((args.base + '/', 'data:')) else None)
        # SpaceTech has its own authenticated editor and readiness contract.
        for language in ('he', 'ar'):
            check_spacetech_roundtrip(browser, 'spacetech', language, base=args.base + '/app')
        page.on('dialog', lambda dialog: dialog.accept() if dialog.type == 'confirm' else dialog.dismiss())
        open_editor(page, args.base, 'premium')
        assert page.locator('#panel-poster-project').input_value() == ''
        test_program(page, args.base, 'premium', args.output)
        assert not errors and not outsiders, (errors, outsiders)

        # Check the same editor accepts a geometry/question change served as configuration.
        isolated = browser.new_page(service_workers='block')

        def modified_profile(route):
            response = route.fetch()
            data = response.json()
            data['questions'][0]['label']['he'] = 'כותרת בדיקה'
            data['layoutMode'] = 'fixed'
            next(box for box in data['boxes'] if box['id'] == 'c-problem')['height'] = 82
            route.fulfill(response=response, json=data)

        isolated.route('**/programs/premium.json', modified_profile)
        open_editor(isolated, args.base, 'premium')
        expect(isolated.locator('label[for="panel-poster-project"]')).to_have_text('כותרת בדיקה')
        assert isolated.locator('#c-problem').evaluate('(el) => el.style.height') == '82px'
        print('Changing configuration alone updated questions and geometry', flush=True)

        await_scope = """async () => (await navigator.serviceWorker.ready).scope"""
        assert page.evaluate(await_scope) == args.base + '/app/'
        page.reload()
        expect(page.locator('html')).to_have_attribute('data-ready', 'true')
        page.wait_for_function('navigator.serviceWorker.controller !== null')
        page.evaluate("fetch('/app/core/editor.js?access_token=mock-not-a-real-token')")
        cached = page.evaluate("""async () => {
          const keys = await caches.keys();
          return (await Promise.all(keys.map(async key => (await (await caches.open(key)).keys())
            .map(entry => new URL(entry.url).pathname + new URL(entry.url).search)))).flat();
        }""")
        allowed = page.evaluate('''async () => {
          const text = await (await fetch('/app/sw.js')).text();
          const paths = text.split('const STATIC_PATHS = new Set([')[1].split('].map')[0];
          return [...paths.matchAll(/'([^']+)'/g)].map(match => '/app/' + match[1]);
        }''')
        assert cached and all(x in allowed for x in cached), cached
        assert '/app/core/editor.js' in cached
        assert '/app/core/editor.js?access_token=mock-not-a-real-token' not in cached
        for path in ('/', '/poster.html', '/pitch.html', '/presentation.html'):
            assert page.goto(args.base + path).ok
            assert page.evaluate('navigator.serviceWorker.controller === null')
        print('Service worker scoped to /app; only explicit static files cached; legacy entry points unclaimed', flush=True)
        browser.close()


if __name__ == '__main__':
    main()
