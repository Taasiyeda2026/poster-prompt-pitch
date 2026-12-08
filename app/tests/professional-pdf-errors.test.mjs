import test from 'node:test';
import assert from 'node:assert/strict';
import {professionalPdfErrorMessage} from '../core/cloud/direct-poster-pdf.js';

test('known error codes give actionable localized messages', () => {
  for (const code of ['session_invalid','access_denied','invalid_poster','service_unavailable','authorization_failed','poster_load_failed','poster_render_timeout','poster_pdf_preflight_failed','render_failed','network']) {
    const he = professionalPdfErrorMessage(code, (h,a) => h);
    const ar = professionalPdfErrorMessage(code, (h,a) => a);
    assert.ok(he.endsWith('(' + code + ')'));
    assert.ok(ar.endsWith('(' + code + ')'));
    assert.notEqual(he, ar);
  }
});

test('arbitrary server messages never appear in the user alert', () => {
  for (const code of ['private token details','__proto__','constructor']) {
    const message = professionalPdfErrorMessage(code, (h,a) => h);
    assert.ok(message.endsWith('(render_failed)'));
    assert.ok(!message.includes(code));
  }
});

import {readFileSync} from 'node:fs';
test('management professional print uses the existing local handoff, not external PDF service', () => {
  const source = readFileSync(new URL('../core/cloud/management-home.js', import.meta.url), 'utf8');
  assert.ok(!source.includes('downloadProfessionalPoster'));
  assert.match(source, /data\?\.professionalPrint !== true/);
  assert.match(source, /item\.activityId \? \{ \.\.\.item, mode: 'pdf-large' \}/);
  assert.match(source, /posterId: item\.posterId, mode: 'pdf-large'/);
  assert.match(source, /openManagement\(item\.program, getLanguage\(\), token, window, archive, selection\)/);
});

test('legacy SpaceTech cloud client resolves staging runtime instead of a baked-in production host', () => {
  const source = readFileSync(new URL('../spacetech/poster-cloud.js', import.meta.url), 'utf8');
  assert.ok(!source.includes('szinlhjuwyiyszdpsdop.supabase.co'));
  assert.ok(!source.includes('sb_publishable_k0IbDJlgPA9KTVuDWrCyFw_Zsa5kZIM'));
  assert.match(source, /cloud-runtime\.json/);
  assert.match(source, /async function cloudConfig/);
});

test('professional print builds a local 500×700 mm PDF instead of window.print or Vercel', () => {
  const source = readFileSync(new URL('../core/cloud/poster-print.js', import.meta.url), 'utf8');
  assert.match(source, /pageWidthMm = 500/);
  assert.match(source, /pageHeightMm = 700/);
  assert.match(source, /PDFDocument/);
  assert.match(source, /toJpeg/);
  assert.match(source, /downloadProfessionalPdf/);
  assert.match(source, /captureProfessionalPosterBytes/);
  assert.match(source, /mergeProfessionalPdfPages/);
  assert.ok(!source.includes('window.print('));
  assert.ok(!source.includes('posterPrintUrl'));
  assert.ok(!source.includes('downloadProfessionalPoster'));
});

test('professional capture skips empty images and stringifies non-Error throws', async () => {
  const source = readFileSync(new URL('../core/cloud/poster-print.js', import.meta.url), 'utf8');
  assert.match(source, /keepProfessionalCaptureNode/);
  assert.match(source, /!node\.getAttribute\('src'\)/);
  assert.match(source, /professionalPdfErrorText/);
  assert.match(source, /capture_failed:\$\{error\.type/);
  const {professionalPdfErrorText} = await import('../core/cloud/poster-print.js');
  assert.equal(professionalPdfErrorText('boom'), 'boom');
  assert.equal(professionalPdfErrorText(new Error('overflow')), 'overflow');
  assert.equal(professionalPdfErrorText({}), 'capture_failed');
  assert.equal(professionalPdfErrorText(null), 'capture_failed');
});
