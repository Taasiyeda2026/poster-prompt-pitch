import { parseAppRoute } from './base-path.js';
import { MODULE_LABELS, enabledModules, modulePath, element } from '../modules/contract.js';
import { mountShell } from '../modules/shell.js';

const status = document.getElementById('hub-status');
const shellRoot = document.getElementById('module-shell');

async function readJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Missing configuration: ' + path);
  return response.json();
}

async function start() {
  const { program } = parseAppRoute();
  if (!program) {
    status.textContent = 'נתיב לא תקין.';
    return;
  }
  const registry = await readJson('programs/registry.json');
  const entry = registry[program];
  if (!entry?.profile) {
    status.textContent = 'אין תצורה לתוכנית.';
    return;
  }
  const profile = await readJson('programs/' + entry.profile);
  const language = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'he';
  document.documentElement.lang = language;

  status.hidden = true;
  shellRoot.hidden = false;
  const main = mountShell(shellRoot, {
    program,
    profile,
    language,
    moduleId: null,
    registryEntry: entry,
  });

  main.append(element('h1', {
    textContent: language === 'ar' ? 'اختيار وحدة' : 'בחירת מודול',
  }));

  const list = element('nav', { className: 'module-card-grid', ariaLabel: 'מודולים' });
  for (const id of enabledModules(profile)) {
    const labels = MODULE_LABELS[id] ?? { he: id };
    const card = element('a', {
      className: 'module-card',
      href: modulePath(program, id),
      textContent: labels[language] ?? labels.he,
    });
    list.append(card);
  }
  main.append(list);
  document.documentElement.dataset.ready = 'true';
}

start().catch(error => {
  console.error(error);
  status.textContent = 'לא הצלחנו לטעון את מרכז המודולים.';
});