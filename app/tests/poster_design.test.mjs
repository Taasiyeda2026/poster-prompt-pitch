import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const load = name => fileURLToPath(new URL(`../core/design/${name}`, import.meta.url));
const sandbox = { URLSearchParams, location: { search: '' }, console };
vm.createContext(sandbox);
for (const name of ['fonts.js', 'typography.js', 'glow-controls.js']) {
  vm.runInContext(fs.readFileSync(load(name), 'utf8'), sandbox, { filename: name });
}
const plain = value => JSON.parse(JSON.stringify(value));
const { PosterFonts: fonts, PosterTypography: typography, PosterGlowControls: glow } = sandbox;

test('the catalog separates print and handwriting fonts and never offers a font that lacks the language', () => {
  const he = fonts.list('he').map(font => font.id);
  assert.deepEqual([...he].sort(), ['alef', 'arimo', 'gveret-levin', 'heebo', 'ibm-plex-sans-hebrew', 'playpen-sans-hebrew', 'rubik']);
  const ar = fonts.list('ar').map(font => font.id);
  assert.deepEqual([...ar].sort(), ['cairo', 'rubik', 'tajawal']);
  for (const id of ['lora', 'alice']) assert.equal(fonts.supports(fonts.get(id), 'he'), false);
  const handwriting = fonts.list('he', 'handwriting').map(font => font.id);
  assert.deepEqual([...handwriting].sort(), ['gveret-levin', 'playpen-sans-hebrew']);
});

test('restricted fonts are not in the catalog', () => {
  const ids = fonts.FONTS.map(font => font.id);
  for (const id of ids) assert.doesNotMatch(id, /choco|pil/i);
});

test('weights offered are the weights that exist, and a request snaps to the nearest one', () => {
  assert.deepEqual(plain(fonts.weights(fonts.get('alef'))), [400, 700]);
  assert.equal(fonts.nearestWeight(fonts.get('alef'), 600), 700);
  assert.equal(fonts.nearestWeight(fonts.get('alef'), 300), 400);
  assert.ok(fonts.weights(fonts.get('rubik')).includes(900));
});

test('typography state is sanitized and falls back to the language default font', () => {
  assert.deepEqual(plain(typography.sanitize({ poster: { font: 'rubik', weight: 700 }, title: { font: 'nope', weight: 5000 }, bogus: {} })),
    { poster: { font: 'rubik', weight: 700 } });
  assert.deepEqual(plain(typography.sanitize(null)), {});
  assert.equal(typography.effectiveFontId({}, 'title', 'he'), 'heebo');
  assert.equal(typography.effectiveFontId({}, 'title', 'ar'), 'tajawal');
  assert.equal(typography.effectiveFontId({ poster: { font: 'rubik' } }, 'answers', 'he'), 'rubik');
  assert.equal(typography.effectiveFontId({ poster: { font: 'rubik' }, answers: { font: 'gveret-levin' } }, 'answers', 'he'), 'gveret-levin');
  assert.equal(typography.effectiveFontId({ poster: { font: 'gveret-levin' } }, 'answers', 'ar'), 'tajawal');
});

test('generated CSS targets each area and snaps weights to real ones', () => {
  assert.equal(typography.buildCss({}, 'he'), '');
  const css = typography.buildCss({ poster: { font: 'rubik' }, title: { font: 'alef', weight: 600 } }, 'he');
  assert.match(css, /#poster #poster-project[^{]*\{font-family:[^}]*Alef[^}]*!important\}/);
  assert.match(css, /#poster #poster-project[^{]*\{font-weight:700!important\}/);
  assert.match(css, /#poster \*[^{]*\{font-family:[^}]*Rubik/);
});

test('blur intensity is a continuous 0-100 scale; none always means off; legacy values stay at full strength', () => {
  assert.equal(glow.clampIntensity(undefined), 100);
  assert.equal(glow.clampIntensity('abc'), 100);
  assert.equal(glow.clampIntensity(-4), 0);
  assert.equal(glow.clampIntensity(140), 100);
  assert.equal(glow.clampIntensity(37.4), 37);
  assert.equal(glow.strength('light', 100), 1);
  assert.equal(glow.strength('dark', 0), 0);
  assert.equal(glow.strength('dark', 40), 0.4);
  assert.equal(glow.strength('none', 100), 0);
});
