#!/usr/bin/env node
/**
 * Generate static GitHub Pages entry points for every program/module route.
 * Uses relative <base href> so /{repo}/app/... and /app/... both resolve assets.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(ROOT, 'app');
const registry = JSON.parse(readFileSync(join(APP, 'programs', 'registry.json'), 'utf8'));

const BOOTSTRAP = `<script>(function(){var p=location.pathname.split('/').filter(Boolean);var i=p.indexOf('app');if(i<0)return;document.write('<base href="/'+p.slice(0,i+1).join('/')+'/">');})();</script>`;

function withBase(html, href) {
  if (html.includes(BOOTSTRAP)) {
    return html.replace(BOOTSTRAP, `<base href="${href}">`);
  }
  return html.replace(/<base\s+href="[^"]*"\s*>/i, `<base href="${href}">`)
    .replace(/<head>\s*/i, `<head>\n<base href="${href}">\n`);
}

function ensureDir(path) {
  mkdirSync(path, { recursive: true });
}

function write(path, contents) {
  ensureDir(dirname(path));
  writeFileSync(path, contents);
  console.log('wrote', path.replace(ROOT + '\\', '').replace(ROOT + '/', ''));
}

let editor = readFileSync(join(APP, 'editor.html'), 'utf8');
let hub = readFileSync(join(APP, 'hub.html'), 'utf8');
let modulePage = readFileSync(join(APP, 'module.html'), 'utf8');

// Canonical templates keep dynamic absolute base for rare direct /app/*.html opens.
if (!editor.includes('document.write') && !editor.includes('<base href=')) {
  editor = editor.replace('<head>', `<head>\n${BOOTSTRAP}`);
  hub = hub.replace('<head>', `<head>\n${BOOTSTRAP}`);
  modulePage = modulePage.replace('<head>', `<head>\n${BOOTSTRAP}`);
  writeFileSync(join(APP, 'editor.html'), editor);
  writeFileSync(join(APP, 'hub.html'), hub);
  writeFileSync(join(APP, 'module.html'), modulePage);
}

const ORIGINAL_ROUTES = { spacetech: new Set(['poster', 'research', 'prompt']) };
const FIXED = new Set(['adaptive-two-column', 'fixed-canvas', 'fixed']);

for (const [program, entry] of Object.entries(registry)) {
  if (!entry?.profile) continue;
  const profilePath = join(APP, 'programs', entry.profile);
  if (!existsSync(profilePath)) continue;
  const profile = JSON.parse(readFileSync(profilePath, 'utf8'));
  const modules = profile.modules || {};
  const layout = profile.layoutMode || 'adaptive-two-column';
  const useEditor = Boolean(modules.poster) && FIXED.has(layout);
  const original = ORIGINAL_ROUTES[program];
  if (!original?.has('poster')) {
    write(join(APP, program, 'index.html'), withBase(useEditor ? editor : hub, '../'));
  }
  write(join(APP, program, 'hub', 'index.html'), withBase(hub, '../../'));
  for (const moduleId of ['research', 'prompt', 'presentation', 'pitch']) {
    if (!modules[moduleId] || original?.has(moduleId)) continue;
    write(join(APP, program, moduleId, 'index.html'), withBase(modulePage, '../../'));
  }
}

console.log('static routes generated');
