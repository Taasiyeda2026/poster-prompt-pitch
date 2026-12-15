import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const read = path => fs.readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const editorHtml = read('../editor.html');
const editorCss = read('../core/editor.css');
const editorJs = read('../core/editor.js');
const startJs = read('../core/start.js');
const registry = JSON.parse(read('../programs/registry.json'));
const aiProfile = JSON.parse(read('../programs/artificial-intelligence.json'));
const appliedIdentity = JSON.parse(read('../programs/applied-ai.json'));
const basePath = read('../core/base-path.js');
const courseTheme = read('../core/themes/rokhim-light.css');
const profileLoader = read('../core/program-profile.js');

test('the AI and applied-AI programs share the same poster template', () => {
  assert.equal(registry['artificial-intelligence'].profile, 'artificial-intelligence.json');
  assert.equal(registry['applied-ai'].profile, registry['artificial-intelligence'].profile);
  assert.equal(registry['applied-ai'].identity, 'applied-ai.json');
});

test('the AI artwork belongs to the course interface, not either poster background gallery', () => {
  const expectedArtwork = 'assets/backgrounds/artificial-intelligence-bg.webp';
  assert.equal(aiProfile.uiBackground, expectedArtwork);
  assert.equal(appliedIdentity.uiBackground, expectedArtwork);
  assert.match(profileLoader, /uiBackground:\s*identity\.uiBackground\s*\?\?\s*template\.uiBackground/);
  assert.equal(aiProfile.backgrounds.some(item => item.id === 'ai-course'), false);
  assert.equal(appliedIdentity.backgrounds.some(item => item.id === 'ai-course'), false);
  assert.deepEqual(aiProfile.backgrounds, appliedIdentity.backgrounds);
  assert.deepEqual(aiProfile.backgrounds.filter(item => !item.retired).map(item => item.id),
    ['white', 'shared-bg38', 'shared-bg39', 'shared-bg40']);
  assert.match(basePath, /profile\?\.uiBackground/);
  assert.match(basePath, /--course-ui-artwork/);
  assert.match(courseTheme, /data-course-ui-background="true"\]\s+body\s*\{[^}]*background-image:\s*var\(--course-ui-artwork\)/s);
  assert.match(editorJs, /if\(id==='ai-course'\)\{/);
});

test('AI poster closing slogans never render a dark or light blur', () => {
  assert.match(editorCss, /html\[data-poster-template="artificial-intelligence"\] #poster #slogan-output::before\s*\{[^}]*content:\s*none\s*!important;[^}]*display:\s*none\s*!important;/s);
  assert.match(editorJs, /activeGlowKinds=\(\)=>isAiPosterTemplate\(\)\?GLOW_KINDS\.filter\(kind=>kind!=='slogan'\):GLOW_KINDS/);
  assert.match(editorJs, /posterProfile\.posterTemplate==='artificial-intelligence'\|\|posterProfile\.program==='artificial-intelligence'/);
  assert.match(editorJs, /if\(isAiPosterTemplate\(\)\)\{glowState\.slogan='none';glowIntensity\.slogan=0;\}/);
  assert.match(editorJs, /function clearAiSloganBacking\(\)/);
  assert.match(editorCss, /#234f91 !important; color: #fff !important;[^}]*font-size: 16px !important; font-weight: 900 !important;/s);
  assert.match(editorJs, /kinds:activeGlowKinds\(\)/);
  assert.match(editorJs, /function applyAllGlow\(\)\{activeGlowKinds\(\)\.forEach\(applyGlow\);if\(isAiPosterTemplate\(\)\)applyGlow\('slogan'\)\}/);
});

test('AI tool card background has a dedicated colour picker and persists with the draft', () => {
  assert.match(editorHtml, /id="ai-tool-bg-control" hidden/);
  assert.equal((editorHtml.match(/id="ai-tool-bg-color"/g) || []).length, 1);
  assert.match(editorHtml, /id="ai-tool-bg-color" value="#eef4ff"/);
  for (const program of ['premium', 'rokhim-olam', 'biomimicry-elementary', 'biomimicry-middle', 'artificial-intelligence', 'applied-ai']) {
    const route = read('../' + program + '/index.html');
    assert.equal((route.match(/id="ai-tool-bg-color"/g) || []).length, 1, program + ' route is generated with the AI colour control');
  }
  assert.match(startJs, /aiToolBgControl\.hidden = document\.documentElement\.dataset\.posterTemplate !== 'artificial-intelligence'/);
  assert.match(editorJs, /aiToolCardBg:G\('ai-tool-bg-color'\)\?\.value\|\|'#eef4ff'/);
  assert.match(editorJs, /d\.aiToolCardBg/);
  assert.match(editorJs, /--ai-tool-card-bg/);
  assert.match(editorCss, /#c-tools \.ai-tool-card\s*\{[^}]*background:\s*var\(--ai-tool-card-bg, #eef4ff\)/s);
  assert.match(editorJs, /צבע רקע תיבות כלי הבינה/);
  assert.match(editorJs, /لون خلفية بطاقات أدوات الذكاء الاصطناعي/);
});

test('updated editor and startup scripts remain syntactically valid', () => {
  assert.doesNotThrow(() => new vm.Script(editorJs, { filename: 'editor.js' }));
  const withoutImports = startJs.replace(/^import .*;\s*$/gm, '');
  assert.doesNotThrow(() => new vm.Script(withoutImports, { filename: 'start.js' }));
});
