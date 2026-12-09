import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PDFDocument } from '../vendor/pdf-lib/pdf-lib-1.17.1.min.mjs';
import {
  classProfessionalPdfErrorMessage,
  classProfessionalPdfFileName,
  classProfessionalPdfHint,
  classProfessionalPdfLabel,
  submittedClassPosters,
} from '../core/cloud/class-professional-pdf.js';
import { mergeProfessionalPdfPages } from '../core/cloud/poster-print.js';

const label = (he, ar) => he;
const pointsPerMillimeter = 72 / 25.4;

async function singlePagePdf() {
  const document = await PDFDocument.create();
  const page = document.addPage([500 * pointsPerMillimeter, 700 * pointsPerMillimeter]);
  const box = [0, 0, 500 * pointsPerMillimeter, 700 * pointsPerMillimeter];
  page.setMediaBox(...box);
  page.setCropBox(...box);
  page.setTrimBox(...box);
  return document.save({ useObjectStreams: false });
}

test('submitted class posters ignore drafts, archives and deleted rows', () => {
  const posters = [
    { id: '1', submittedAt: '2026-12-01', archived: false, deleted: false },
    { id: '2', submittedAt: null, archived: false, deleted: false },
    { id: '3', submittedAt: '2026-12-01', archived: true, deleted: false },
    { id: '4', submittedAt: '2026-12-01', archived: false, deleted: true },
    { id: '5', submittedAt: '2026-12-02', archived: false, deleted: false },
  ];
  assert.deepEqual(submittedClassPosters(posters).map(poster => poster.id), ['1', '5']);
  assert.deepEqual(submittedClassPosters(), []);
});

test('class PDF labels and filenames stay localized and stable', () => {
  assert.match(classProfessionalPdfLabel(3, label), /הפקת PDF כיתתי \(3 פוסטרים\)/);
  assert.match(classProfessionalPdfHint(label), /50×70/);
  assert.equal(
    classProfessionalPdfFileName({
      program: 'יישומי AI',
      school: 'בית ספר לדוגמה',
      classGroup: 'ז׳ 2',
      count: 4,
    }),
    'יישומי AI - בית ספר לדוגמה - ז׳ 2 - 4 - 50x70.pdf'
  );
  assert.match(classProfessionalPdfErrorMessage({ message: 'overflow', posterTitle: 'מיזם א' }, label), /מיזם א/);
});

test('merging professional pages keeps exact 500×700 mm boxes without rewriting page count', async () => {
  const pages = [await singlePagePdf(), await singlePagePdf(), await singlePagePdf()];
  const merged = await mergeProfessionalPdfPages(pages, 'class-demo');
  const document = await PDFDocument.load(merged);
  assert.equal(document.getPageCount(), 3);
  assert.equal(document.getTitle(), 'class-demo');
  for (const page of document.getPages()) {
    const { width, height } = page.getMediaBox();
    assert.ok(Math.abs(width / pointsPerMillimeter - 500) < 0.01);
    assert.ok(Math.abs(height / pointsPerMillimeter - 700) < 0.01);
  }
});

test('management overview wires class print through the shared handoff, not a new service', () => {
  const overview = readFileSync(new URL('../core/cloud/management-overview.js', import.meta.url), 'utf8');
  const home = readFileSync(new URL('../core/cloud/management-home.js', import.meta.url), 'utf8');
  const handoff = readFileSync(new URL('../core/cloud/management-handoff.js', import.meta.url), 'utf8');
  const access = readFileSync(new URL('../core/cloud/access.js', import.meta.url), 'utf8');
  assert.match(overview, /onClassPrint/);
  assert.match(overview, /submittedClassPosters\(activity\.posters\)/);
  assert.match(overview, /confirmClassProfessionalPrint/);
  assert.match(home, /onClassPrint: printClass/);
  assert.match(home, /openManagement\([\s\S]*classGroup/);
  assert.match(handoff, /classPrint/);
  assert.match(access, /openClassPrintFromManagement/);
  assert.match(access, /runClassProfessionalPrint/);
  assert.ok(!home.includes('downloadProfessionalPoster'));
  assert.ok(!access.includes('posterPrintUrl'));
});

 test('confirmed class export is not blocked by the overview busy button', () => {
  const home = readFileSync(new URL('../core/cloud/management-home.js', import.meta.url), 'utf8');
  const overview = readFileSync(new URL('../core/cloud/management-overview.js', import.meta.url), 'utf8');
  const callback = home.slice(home.indexOf('const printClass ='), home.indexOf('async function centralConfiguration'));
  assert.match(overview, /classBtn\.disabled = true;\s*try \{\s*await onClassPrint/);
  assert.doesNotMatch(callback, /if\s*\([^)]*button\.disabled/);
  assert.match(callback, /if \(!token \|\| data\?\.professionalPrint !== true\) return/);
  assert.match(callback, /openManagement\(/);
});
