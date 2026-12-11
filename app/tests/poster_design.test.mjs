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

test('catalog font identifiers are unique', () => {
  const ids = fonts.FONTS.map(font => font.id);
  assert.equal(new Set(ids).size, ids.length);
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
  assert.match(css, /#poster#poster#poster #poster-project[^{]*\{font-family:[^}]*Alef[^}]*!important\}/);
  assert.match(css, /#poster#poster#poster #poster-project[^{]*\{font-weight:700!important\}/);
  assert.match(css, /#poster#poster#poster \*[^{]*\{font-family:[^}]*Rubik/);
});

test('style labels are numbered and localized without changing font IDs', () => {
  assert.deepEqual(plain(fonts.list('he').map(font => typography.styleLabel(font, 'he'))),
    ['סגנון 1', 'סגנון 2', 'סגנון 3', 'סגנון 4', 'סגנון 5', 'סגנון 6', 'סגנון 7']);
  assert.deepEqual(plain(fonts.list('ar').map(font => typography.styleLabel(font, 'ar'))),
    ['النمط 1', 'النمط 2', 'النمط 3']);
});

test('answer overrides target visible and numbered answers above theme defaults', () => {
  const css = typography.buildCss({ poster: {font:'rubik',weight:700}, answers:{font:'alef',weight:400} }, 'he');
  assert.match(css, /#poster#poster#poster \.box textarea/);
  assert.match(css, /#poster#poster#poster \.numbered-answer span/);
  assert.match(css, /#poster#poster#poster \.box textarea[^\n]*font-family:[^}]*Alef/);
  assert.match(css, /#poster#poster#poster \.box textarea[^\n]*font-weight:400!important/);
});

test('headings expose only genuine bold or extra bold weights', () => {
  assert.deepEqual(plain(typography.headingWeights(fonts.get('rubik'))), [700,800]);
  assert.deepEqual(plain(typography.headingWeights(fonts.get('alef'))), [700]);
  assert.deepEqual(plain(typography.headingWeights(fonts.get('gveret-levin'))), []);
});
test('Tajawal reuses existing CSS faces and does not register duplicates', async () => {
  const calls = [];
  const existing = {family:'Tajawal', weight:'400', style:'normal',
    load:async()=>{calls.push('css');return existing;}};
  const registered = [];
  sandbox.document = {fonts:{
    [Symbol.iterator]:function*(){yield existing;yield* registered;},
    add(face){registered.push(face);},
  }};
  sandbox.FontFace = class {constructor(){calls.push('duplicate');}load(){return Promise.resolve(this);}};
  try {
    assert.equal(await fonts.ensure('tajawal', [400]), true);
    assert.deepEqual(calls, ['css']);
    assert.equal(registered.length, 0);
  } finally {
    delete sandbox.document;
    delete sandbox.FontFace;
  }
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

test('title, description and logo area accept an extra opacity level above 100; the slogan stays capped', () => {
  for (const kind of ['title', 'desc', 'logo']) assert.equal(glow.maxIntensity(kind), 125, kind);
  assert.equal(glow.maxIntensity('slogan'), 100);
  // Saved values up to 125 survive when the area allows them; everything else clamps to 100.
  assert.equal(glow.clampIntensity(125, 100, glow.maxIntensity('title')), 125);
  assert.equal(glow.clampIntensity(200, 100, glow.maxIntensity('desc')), 125);
  assert.equal(glow.clampIntensity(125, 100, glow.maxIntensity('slogan')), 100);
  // The slider keeps scaling the original look up to 100 and never exceeds it...
  assert.equal(glow.strength('light', 125), 1);
  assert.equal(glow.strength('dark', 40), 0.4);
  // ...and the extra levels raise the shape's own opacity (0 at 100, 1 at 125); none stays off.
  assert.equal(glow.boost('light', 100), 0);
  assert.equal(glow.boost('dark', 50), 0);
  assert.equal(glow.boost('dark', 125), 1);
  assert.ok(Math.abs(glow.boost('light', 112.5) - 0.5) < 0.05);
  assert.equal(glow.boost('none', 125), 0);
});
