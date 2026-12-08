"""Generate professional 50×70 cm PDFs in the page and inspect the downloaded bytes."""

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
        window.professionalPdfStatus = null;
        delete window.professionalPdfBytes;
    }""")
    started = time.perf_counter()
    page.evaluate("""async metadata => {
        const script = new URL(metadata.program === 'spacetech'
          ? '../core/cloud/poster-print.js' : 'core/cloud/poster-print.js', document.baseURI);
        await (await import(script)).printManagedPoster('pdf-large', {
          program: metadata.name, school: metadata.school, label: (he, ar) => metadata.language === 'ar' ? ar : he,
        });
    }""", {'program': program, 'language': language, 'name': name, 'school': data['school']})
    page.wait_for_function("window.professionalPdfStatus === 'ready'", timeout=120000)
    assert page.evaluate('window.printInvoked !== true'), (program, language, 'professional path must not use window.print')
    # Fit runs only while capturing; reset restores screen fonts, so max-filled
    # fixtures may overflow again on screen even though the PDF itself fitted.
    assert not page.locator('html').evaluate("node => node.classList.contains('poster-professional')"), (program, language)
    assert page.evaluate('Boolean(window.professionalPdfBytes && window.professionalPdfFileName)'), (program, language)
    file_name, large = page.evaluate("""() => {
        const bytes = window.professionalPdfBytes;
        const chunks = [];
        for (let offset = 0; offset < bytes.length; offset += 16384) {
            chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)));
        }
        return [window.professionalPdfFileName, btoa(chunks.join(''))];
    }""")
    large = base64.b64decode(large)
    assert file_name.endswith('50x70 cm.pdf'), file_name
    result = preflight(large)
    elapsed = time.perf_counter() - started
    with fitz.open(stream=ordinary, filetype='pdf') as a4, fitz.open(stream=large, filetype='pdf') as pdf:
        assert_page(a4, 210, 297)
        assert_page(pdf, 500, 700)
        poster = pdf[0]
        source = a4[0]
        assert abs(poster.rect.width / POINTS_PER_MM - 500) < .01
        assert abs(poster.rect.height / POINTS_PER_MM - 700) < .01
        images = poster.get_image_info()
        assert images, (program, language, 'professional PDF must contain the poster artwork')
        dpi = min(
            min(item['width'] * 72 / abs(item['transform'][0]),
                item['height'] * 72 / abs(item['transform'][3]))
            for item in images
        )
        assert dpi >= 290, (program, language, dpi)
        # The downloaded sheet must still read as the same poster as A4, scaled to 50×70.
        margin = (500 - 210 * 700 / 297) / 2 * POINTS_PER_MM
        bounds = fitz.Rect(margin, 0, poster.rect.width - margin, poster.rect.height)
        baseline = raster(source)
        scaled = raster(poster, bounds).resize(baseline.size, Image.Resampling.LANCZOS)
        difference = max(ImageStat.Stat(ImageChops.difference(baseline, scaled)).mean)
        assert difference < 24, (program, language, difference)
        print(f'PASS {program} {language}: {poster.rect.width/POINTS_PER_MM:.2f}×'
              f'{poster.rect.height/POINTS_PER_MM:.2f} mm, {dpi:.0f} DPI page image, '
              f'{len(large)/1024:.0f} KiB, {elapsed:.2f} s, A4 difference {difference:.1f}, mode {result["mode"]}', flush=True)
        if output and program != 'applied-ai' and language == ('ar' if program in (
                'spacetech', 'biomimicry-middle', 'artificial-intelligence') else 'he'):
            (output / file_name).write_bytes(large)
            report = output / 'preflight.json'
            results = json.loads(report.read_text()) if report.exists() else {}
            results[file_name] = result
            report.write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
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
