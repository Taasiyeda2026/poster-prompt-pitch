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

test('the AI and applied-AI programs share the same poster template', () => {
  assert.equal(registry['artificial-intelligence'].profile, 'artificial-intelligence.json');
  assert.equal(registry['applied-ai'].profile, registry['artificial-intelligence'].profile);
  assert.equal(registry['applied-ai'].identity, 'applied-ai.json');
});

test('AI poster closing slogans never render a dark or light blur', () => {
  assert.match(editorCss, /html\[data-poster-template="artificial-intelligence"\] #poster #slogan-output::before\s*\{[^}]*content:\s*none\s*!important;[^}]*display:\s*none\s*!important;/s);
  assert.match(editorJs, /activeGlowKinds=\(\)=>isAiPosterTemplate\(\)\?GLOW_KINDS\.filter\(kind=>kind!=='slogan'\):GLOW_KINDS/);
  assert.match(editorJs, /posterProfile\.posterTemplate==='artificial-intelligence'\|\|posterProfile\.program==='artificial-intelligence'/);
  assert.match(editorJs, /if\(isAiPosterTemplate\(\)\)\{glowState\.slogan='none';glowIntensity\.slogan=0;\}/);
  assert.match(editorJs, /kinds:activeGlowKinds\(\)/);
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
