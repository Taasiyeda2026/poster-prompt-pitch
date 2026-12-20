"""Browser acceptance for class professional PDF merge and overview controls."""

import base64
import io
import os
from pathlib import Path
from urllib.parse import urlsplit

import fitz
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

POINTS_PER_MM = 72 / 25.4


def sample_image(size, label):
    image = Image.new('RGB', size, '#173960')
    draw = ImageDraw.Draw(image)
    width, height = size
    draw.ellipse((0, 0, width, height), fill='#0c8774')
    draw.rectangle((width // 4, height // 3, 3 * width // 4, 2 * height // 3), fill='#f7bf52')
    draw.text((width // 2, height // 2), label, fill='#2c3650', font_size=min(size) // 10, anchor='mm')
    buffer = io.BytesIO()
    image.save(buffer, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(buffer.getvalue()).decode()


def fill_poster(page, photo, logo):
    page.evaluate("""async ({photo, logo}) => {
        const school = 'בית ספר לדוגמה';
        const sample = 'חקר וניסוי ולמידה מהתוצאות יחד עם חברי הקבוצה ';
        const values = {'poster-school': school, 'poster-class': 'ז׳ 2'};
        for (const {id} of FILL_FIELDS) {
          const field = document.getElementById(id);
          const limit = Number(field?.dataset.max || field?.getAttribute('maxlength'));
          if (!limit || !['INPUT','TEXTAREA'].includes(field.tagName)) continue;
          const value = id === 'poster-project' ? 'מיזם כיתתי ' : sample;
          values[id] = value.repeat(Math.ceil(limit / value.length)).slice(0, limit);
        }
        await posterEditor.open({
          id: 'class-print-fixture',
          readOnly: true,
          save: () => true,
          draft: {
            values,
            images: {main: photo, one: photo, two: photo},
            participants: ['יעל', 'אדם'],
          },
        });
        await posterEditor.schoolLogo(logo);
        await document.getElementById('img-main').decode();
    }""", {'photo': photo, 'logo': logo})


def main():
    base = os.getenv('POSTER_PRINT_BASE', 'http://127.0.0.1:8056/app')
    photo = sample_image((3300, 2500), 'CLASS')
    logo = sample_image((800, 800), 'SCHOOL')
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.getenv('CHROMIUM_PATH') or '/usr/local/bin/google-chrome',
            args=['--no-sandbox', '--disable-gpu'],
        )
        page = browser.new_page(service_workers='block', viewport={'width': 1440, 'height': 900})
        page.route('**/*', lambda route: route.continue_()
                   if urlsplit(route.request.url).netloc == urlsplit(base).netloc else route.abort())

        page.goto(f'{base}/premium/?lang=he', wait_until='domcontentloaded')
        page.wait_for_function('window.posterEditor')
        page.wait_for_function("document.documentElement.dataset.ready === 'true'")
        fill_poster(page, photo, logo)
        page.evaluate('window.print = () => { window.printInvoked = true; }')

        # Individual professional path still downloads one 500×700 page.
        page.evaluate("""async () => {
            window.printInvoked = false;
            delete window.professionalPdfBytes;
            const {captureProfessionalPosterBytes} = await import(new URL('core/cloud/poster-print.js', document.baseURI));
            await window.producePdf(async () => {
              await captureProfessionalPosterBytes({
                program: 'יישומי AI', school: 'בית ספר לדוגמה', label: (he) => he, download: true,
              });
            });
        }""")
        page.wait_for_function("window.professionalPdfStatus === 'ready'", timeout=120000)
        assert page.evaluate('window.printInvoked !== true')
        single = base64.b64decode(page.evaluate("""() => {
            const bytes = window.professionalPdfBytes;
            const chunks = [];
            for (let offset = 0; offset < bytes.length; offset += 16384) {
              chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)));
            }
            return btoa(chunks.join(''));
        }"""))
        with fitz.open(stream=single, filetype='pdf') as pdf:
            assert len(pdf) == 1
            assert abs(pdf[0].rect.width / POINTS_PER_MM - 500) < 0.01
            assert abs(pdf[0].rect.height / POINTS_PER_MM - 700) < 0.01
        print('PASS individual professional capture still 500×700', flush=True)

        # Capture three pages serially without intermediate downloads, then merge.
        merged_b64 = page.evaluate("""async () => {
            const print = await import(new URL('core/cloud/poster-print.js', document.baseURI));
            const klass = await import(new URL('core/cloud/class-professional-pdf.js', document.baseURI));
            const pages = [];
            for (let index = 0; index < 3; index++) {
              await window.producePdf(async () => {
                pages.push(await print.captureProfessionalPosterBytes({
                  program: 'יישומי AI',
                  school: 'בית ספר לדוגמה',
                  label: (he) => he,
                  download: false,
                }));
              });
            }
            const fileName = klass.classProfessionalPdfFileName({
              program: 'יישומי AI',
              school: 'בית ספר לדוגמה',
              classGroup: 'ז׳ 2',
              count: pages.length,
            });
            const merged = await print.mergeProfessionalPdfPages(pages, fileName.replace(/\\.pdf$/i, ''));
            window.professionalPdfBytes = merged;
            window.professionalPdfFileName = fileName;
            window.professionalPdfStatus = 'ready';
            const chunks = [];
            for (let offset = 0; offset < merged.length; offset += 16384) {
              chunks.push(String.fromCharCode(...merged.subarray(offset, offset + 16384)));
            }
            return btoa(chunks.join(''));
        }""")
        merged = base64.b64decode(merged_b64)
        file_name = page.evaluate('window.professionalPdfFileName')
        assert file_name == 'יישומי AI - בית ספר לדוגמה - ז׳ 2 - 3 - 50x70.pdf', file_name
        with fitz.open(stream=merged, filetype='pdf') as pdf:
            assert len(pdf) == 3
            for page_pdf in pdf:
                assert abs(page_pdf.rect.width / POINTS_PER_MM - 500) < 0.01
                assert abs(page_pdf.rect.height / POINTS_PER_MM - 700) < 0.01
        print(f'PASS class merge: 3 pages at 500×700 mm, file={file_name}', flush=True)

        # Overview UI: submitted vs empty class controls, ignoring draft-only rows for the count.
        page.goto(f'{base}/', wait_until='domcontentloaded')
        result = page.evaluate("""async () => {
            HTMLDialogElement.prototype.showModal = function showModal() {
              this.setAttribute('open', '');
              this.returnValue = 'confirm';
              queueMicrotask(() => this.dispatchEvent(new Event('close')));
            };
            const root = document.createElement('div');
            document.body.append(root);
            const {mountManagementOverview} = await import(new URL('core/cloud/management-overview.js', document.baseURI));
            let classPayload = null;
            const api = mountManagementOverview(root, {
              icons: {},
              label: (he) => he,
              getLanguage: () => 'he',
              onOpen: () => {},
              onRefresh: async () => {},
              allowProfessionalPrint: () => true,
              onPrint: () => {},
              onClassPrint: async (_button, item) => { classPayload = item; },
            });
            const submittedId = '22222222-2222-2222-2222-222222222222';
            const draftId = '33333333-3333-3333-3333-333333333333';
            const emptyDraftId = '11111111-1111-1111-1111-111111111111';
            api([{
              program: 'applied-ai',
              admin: true,
              activities: [{
                id: 'activity-class-1',
                school: 'בית ספר אלפא',
                classGroup: 'ח׳ 3',
                posters: [
                  {id: submittedId, title: 'הוגש', submittedAt: '2026-12-01', archived: false, deleted: false, updatedAt: '2026-12-01'},
                  {id: draftId, title: 'טיוטה', submittedAt: null, archived: false, deleted: false, updatedAt: '2026-12-01'},
                ],
              }, {
                id: 'activity-class-empty',
                school: 'בית ספר אלפא',
                classGroup: 'ח׳ 4',
                posters: [
                  {id: emptyDraftId, title: 'טיוטה בלבד', submittedAt: null, archived: false, deleted: false, updatedAt: '2026-12-01'},
                ],
              }, {
                id: 'activity-class-zero',
                school: 'בית ספר אלפא',
                grade: 'ד׳', classGroup: '',
                posters: [],
              }, {
                id: 'activity-class-parallel',
                school: 'בית ספר אלפא',
                grade: 'ד׳', classGroup: null,
                posters: [],
              }],
            }], {}, (program) => program === 'applied-ai' ? 'יישומי AI' : program, {role: 'admin'});
            root.querySelectorAll('.mgmt-course-toggle').forEach(button => button.click());
            const defaults = [...root.querySelectorAll(".mgmt-group")].map(node => node.dataset.activityId);
            root.querySelector('[data-overview-filter="showAllClasses"]').click();
            const activeClasses = [...root.querySelectorAll('.mgmt-group')].map(node => node.dataset.activityId);
            root.querySelector('[data-overview-filter="showAllClasses"]').click();
            root.querySelectorAll('.mgmt-group-toggle').forEach(button => button.click());
            const buttons = [...root.querySelectorAll('.mgmt-class-print button')].map(button => ({
              text: button.textContent.trim(),
              disabled: button.disabled,
            }));
            const enabled = [...root.querySelectorAll('.mgmt-class-print button')].find(button => !button.disabled);
            enabled.click();
            await new Promise(resolve => setTimeout(resolve, 30));
            return {
              buttons,
              defaults,
              activeClasses,
              hints: [...root.querySelectorAll('.mgmt-class-print-hint')].map(node => node.textContent.trim()),
              classPayload,
            };
        }""")
        assert result["defaults"] == ["activity-class-1", "activity-class-empty", "activity-class-zero", "activity-class-parallel"], result
        assert result['activeClasses'] == ['activity-class-1', 'activity-class-empty'], result
        assert result['buttons'] == [
            {'text': 'הפקת PDF כיתתי (1 פוסטרים)', 'disabled': False},
            {'text': 'הפקת PDF כיתתי (0 פוסטרים)', 'disabled': True},
            {'text': 'הפקת PDF כיתתי (0 פוסטרים)', 'disabled': True},
            {'text': 'הפקת PDF כיתתי (0 פוסטרים)', 'disabled': True},
        ], result['buttons']
        assert all('50×70' in hint for hint in result['hints'])
        assert result['classPayload'] == {
            'program': 'applied-ai',
            'programName': 'יישומי AI',
            'activityId': 'activity-class-1',
            'school': 'בית ספר אלפא',
            'classGroup': 'ח׳ 3',
            'posterIds': ['22222222-2222-2222-2222-222222222222'],
        }, result['classPayload']
        print('PASS overview class button filters submitted posters only', flush=True)
        browser.close()


if __name__ == '__main__':
    main()
