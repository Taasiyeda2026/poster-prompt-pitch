"""Print all layouts with Chromium and inspect real PDFs with MuPDF."""

import base64
import io
import json
import os
import time
from pathlib import Path
from urllib.parse import urlsplit

import fitz
from PIL import Image, ImageChops, ImageDraw, ImageStat
from playwright.sync_api import sync_playwright

from print_preflight import preflight

PROGRAMS = {
    'spacetech': 'טכנולוגיות החלל',
    'premium': 'יזמות פרימיום',
    'rokhim-olam': 'רוקחים עולם',
    'biomimicry-elementary': 'ביומימיקרי יסודי',
    'biomimicry-middle': 'ביומימיקרי חטיבה',
    'artificial-intelligence': 'בינה מלאכותית',
    'applied-ai': 'יישומי AI',
}
POINTS_PER_MM = 72 / 25.4


def sample_image(size, label):
    image = Image.new('RGB', size, '#173960')
    draw = ImageDraw.Draw(image)
    width, height = size
    draw.ellipse((0, 0, width, height), fill='#0c8774')
    draw.rectangle((width//4, height//3, 3*width//4, 2*height//3), fill='#f7bf52')
    draw.text((width//2, height//2), label, fill='#2c3650', font_size=min(size)//10, anchor='mm')
    buffer = io.BytesIO()
    image.save(buffer, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(buffer.getvalue()).decode()


def assert_page(pdf, width, height):
    assert len(pdf) == 1
    # Chromium rounds the CSS page to printer units before writing the MediaBox.
    assert abs(pdf[0].rect.width - width*POINTS_PER_MM) < 1
    assert abs(pdf[0].rect.height - height*POINTS_PER_MM) < 1


def raster(page, clip=None):
    pixmap = page.get_pixmap(matrix=fitz.Matrix(.5, .5), clip=clip, alpha=False)
    return Image.frombytes('RGB', (pixmap.width, pixmap.height), pixmap.samples)


def fill_and_print(page, base, program, name, language, photo, logo, output):
    page.goto(f'{base}/{program}/?lang={language}', wait_until='domcontentloaded')
    page.wait_for_function('window.posterEditor')
    if program != 'spacetech':
        page.wait_for_function("document.documentElement.dataset.ready === 'true'")
    data = page.evaluate("""async ({photo, logo, language}) => {
        const ar = language === 'ar';
        const school = ar ? 'مدرسة الاختبار' : 'בית ספר לדוגמה';
        const sample = ar ? 'بحث وتجربة وتعلّم من النتائج مع أعضاء الفريق ' : 'חקר וניסוי ולמידה מהתוצאות יחד עם חברי הקבוצה ';
        const values = {'poster-school':school, 'poster-class':ar ? 'السابع ٢' : 'ז׳ 2'};
        let filled = 0;
        for (const {id} of FILL_FIELDS) {
          const field = document.getElementById(id);
          const limit = Number(field?.dataset.max || field?.getAttribute('maxlength'));
          if (!limit || !['INPUT','TEXTAREA'].includes(field.tagName)) continue;
          const value = id === 'poster-project' ? (ar ? 'مشروع المعرض ' : 'מיזם לתערוכה ') : sample;
          values[id] = value.repeat(Math.ceil(limit / value.length)).slice(0, limit);
          filled++;
        }
        await posterEditor.open({id:'print-fixture', readOnly:true, save:()=>true,
          draft:{values, images:{main:photo, one:photo, two:photo},
            design: {bgId: window.posterProfile?.posterTemplate === 'artificial-intelligence' ||
              window.posterProfile?.program === 'artificial-intelligence' ? 'ai-course' : undefined},
            participants:[ar ? 'ليان' : 'יעל', ar ? 'آدم' : 'אדם']}});
        await posterEditor.schoolLogo(logo);
        await document.getElementById('img-main').decode();
        if (document.getElementById('img-main').naturalWidth !== 3300) throw Error('Source photo loses pixels');
        window.print = () => { window.printInvoked = true; };
        return {school, filled};
    }""", {'photo': photo, 'logo': logo, 'language': language})
    assert data['filled'] >= 8, (program, data)
    page.evaluate('window.producePdf()')
    assert page.evaluate('window.printInvoked === true || (typeof posterAnswersOverflow === "function" && posterAnswersOverflow())'), (program, language)
    ordinary = page.pdf(prefer_css_page_size=True, print_background=True)
    page.evaluate("""() => {
        window.dispatchEvent(new Event('afterprint'));
        window.printInvoked = false;
    }""")
    started = time.perf_counter()
    page.evaluate("""async metadata => {
        const script = new URL(metadata.program === 'spacetech'
          ? '../core/cloud/poster-print.js' : 'core/cloud/poster-print.js', document.baseURI);
        await (await import(script)).printManagedPoster('pdf-large', {
          program: metadata.name, school: metadata.school, label: (he, ar) => metadata.language === 'ar' ? ar : he,
        });
    }""", {'program': program, 'language': language, 'name': name, 'school': data['school']})
    assert page.evaluate('window.printInvoked === true'), (program, language, 'professional print blocked')
    assert not page.evaluate("typeof posterAnswersOverflow === 'function' && posterAnswersOverflow()"), (program, language)
    assert name in page.title() and data['school'] in page.title() and page.title().endswith('50x70 cm')
    file_name = page.title() + '.pdf'
    proof = page.pdf(prefer_css_page_size=True, print_background=True, display_header_footer=False)
    large = base64.b64decode(page.evaluate("""async ({proof, program}) => {
        const path = program === 'spacetech' ? '../core/cloud/professional-pdf.mjs' : 'core/cloud/professional-pdf.mjs';
        const {finalizeProfessionalPdf} = await import(new URL(path, document.baseURI));
        const bytes = await finalizeProfessionalPdf(Uint8Array.from(atob(proof), char => char.charCodeAt(0)));
        const chunks = [];
        for (let offset = 0; offset < bytes.length; offset += 16384) {
            chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)));
        }
        return btoa(chunks.join(''));
    }""", {'proof': base64.b64encode(proof).decode(), 'program': program}))
    result = preflight(large)
    with fitz.open(stream=proof, filetype='pdf') as before, fitz.open(stream=large, filetype='pdf') as after:
        def artwork(doc):
            return [doc.xref_stream_raw(xref) for xref in doc[0].get_contents()]
        assert artwork(before) == artwork(after), 'Creative content streams were rewritten'
        assert before[0].get_text() == after[0].get_text()
        def image_streams(doc):
            images = {xref for image in doc[0].get_images(full=True) for xref in image[:2] if xref}
            return sorted(doc.xref_stream_raw(xref) for xref in images)
        assert image_streams(before) == image_streams(after), 'Image or stencil streams were rewritten'
    elapsed = time.perf_counter() - started
    with fitz.open(stream=ordinary, filetype='pdf') as a4, fitz.open(stream=large, filetype='pdf') as pdf:
        assert_page(a4, 210, 297)
        assert_page(pdf, 500, 700)
        poster = pdf[0]
        source = a4[0]
        assert poster.get_fonts(), (program, language, 'poster text must stay vector')
        assert len(poster.get_text().strip()) >= len(source.get_text().strip()) * .97, (program, language)
        photos = [item for item in poster.get_image_info() if item['height'] == 2500 and item['width'] <= 3300]
        assert photos, (program, language, 'full-resolution uploaded photo missing', [(i['width'], i['height']) for i in poster.get_image_info()])
        assert any(item['width'] == 800 for item in poster.get_image_info()), (program, language, 'school logo missing')
        dpi = min(min(item['width'] * 72 / abs(item['transform'][0]),
                      item['height'] * 72 / abs(item['transform'][3])) for item in photos)
        assert dpi >= 300, (program, language, dpi)
        # Compare the whole printed design with A4, cropping only the added side margins.
        margin = (500 - 210 * 699 / 297) / 2 * POINTS_PER_MM
        bounds = fitz.Rect(margin, .5*POINTS_PER_MM, poster.rect.width - margin, poster.rect.height - .5*POINTS_PER_MM)
        baseline = raster(source)
        scaled = raster(poster, bounds).resize(baseline.size, Image.Resampling.LANCZOS)
        difference = max(ImageStat.Stat(ImageChops.difference(baseline, scaled)).mean)
        assert difference < 16, (program, language, difference)
        print(f'PASS {program} {language}: {poster.rect.width/POINTS_PER_MM:.2f}×'
              f'{poster.rect.height/POINTS_PER_MM:.2f} mm, {dpi:.0f} DPI sample photo, '
              f'{len(large)/1024:.0f} KiB, {elapsed:.2f} s, A4 difference {difference:.1f}', flush=True)
        if output and program != 'applied-ai' and language == ('ar' if program in (
                'spacetech', 'biomimicry-middle', 'artificial-intelligence') else 'he'):
            (output / file_name).write_bytes(large)
            report = output / 'preflight.json'
            results = json.loads(report.read_text()) if report.exists() else {}
            results[file_name] = result
            report.write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    page.evaluate("window.dispatchEvent(new Event('afterprint'))")
    assert not page.locator('html').evaluate("node => node.classList.contains('poster-professional')")


def main():
    base = os.getenv('POSTER_PRINT_BASE', 'http://127.0.0.1:8056/app')
    destination = os.getenv('POSTER_PRINT_OUTPUT')
    output = Path(destination) if destination else None
    if output:
        output.mkdir(parents=True, exist_ok=True)
    photo = sample_image((3300, 2500), 'EXPO')
    logo = sample_image((800, 800), 'SCHOOL')
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or '/usr/bin/chromium')
        for program, name in PROGRAMS.items():
            for language in ('he', 'ar'):
                page = browser.new_page(service_workers='block', viewport={'width':1440, 'height':900})
                page.route('**/*', lambda route: route.continue_()
                           if urlsplit(route.request.url).netloc == urlsplit(base).netloc else route.abort())
                fill_and_print(page, base, program, name, language, photo, logo, output)
                page.close()


if __name__ == '__main__':
    main()
