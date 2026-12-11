import { elementaryLessons } from '../spacetech/group-header.js';
import {
  MODULE_LABELS,
  approvedReturnPath,
  enabledModules,
  modulePath,
  element,
} from './contract.js';
import { withSessionParams, loadGroupSession } from '../core/cloud/group-session.js';

function hubPath(program) {
  return modulePath(program, 'hub').replace(/hub\/?$/, 'hub/');
}

function linkFor(program, id, language, cloud) {
  if (id === 'poster') {
    const url = new URL(modulePath(program, 'poster'), location.origin);
    if (language === 'ar') url.searchParams.set('lang', 'ar');
    if (cloud) url.searchParams.set('mode', 'cloud');
    return url.pathname + url.search;
  }
  const path = modulePath(program, id);
  return cloud ? withSessionParams(path, language) : `${path}${language === 'ar' ? '?lang=ar' : ''}`;
}

export function mountShell(root, {
  program,
  profile,
  language,
  moduleId,
  registryEntry,
  hubMode = false,
  groupTitle = '',
}) {
  root.replaceChildren();
  root.className = 'module-shell';

  const brand = profile.brand ?? {};
  const session = loadGroupSession(program);
  const cloud = Boolean(session) || new URLSearchParams(location.search).get('mode') === 'cloud';
  const header = element('header', { className: 'module-shell-header' });
  const brandBlock = element('div', { className: 'module-shell-brand' }, [
    element('img', { src: brand.logo ?? '', alt: '' }),
    element('div', {}, [
      element('strong', { textContent: brand.title ?? program }),
      element('small', {
        textContent: groupTitle || session?.title || brand.subtitle || '',
      }),
    ]),
  ]);
  header.append(brandBlock);

  const nav = element('nav', { className: 'module-shell-nav', ariaLabel: 'מודולי התוכנית' });
  if (!hubMode) {
    const hubLink = element('a', {
      href: withSessionParams(hubPath(program), language),
      textContent: language === 'ar' ? 'مساحة العمل' : 'מרחב העבודה',
    });
    nav.append(hubLink);
  }
  for (const id of enabledModules(profile)) {
    if (id === 'presentation' && profile.studentWorkspace?.modules
      && !profile.studentWorkspace.modules.includes('presentation')) {
      continue;
    }
    const labels = MODULE_LABELS[id] ?? { he: id };
    const link = element('a', {
      href: linkFor(program, id, language, cloud || Boolean(profile.studentWorkspace)),
      textContent: program === 'biomimicry-elementary' ? (elementaryLessons[language]?.[id] ?? labels[language] ?? labels.he) : (labels[language] ?? labels.he),
    });
    if (id === moduleId) link.setAttribute('aria-current', 'page');
    nav.append(link);
  }
  header.append(nav);

  const actions = element('div', { className: 'module-shell-actions' });
  if (profile.translations || profile.modules) {
    const toggle = element('button', {
      type: 'button',
      className: 'shell-btn',
      textContent: language === 'ar' ? 'עברית' : 'العربية',
    });
    toggle.addEventListener('click', () => {
      const url = new URL(location.href);
      url.searchParams.set('lang', language === 'ar' ? 'he' : 'ar');
      location.href = url.pathname + url.search;
    });
    actions.append(toggle);
  }
  const returnHref = hubMode
    ? approvedReturnPath(registryEntry?.returnPath ?? profile.navigation?.returnPath)
    : withSessionParams(hubPath(program), language);
  actions.append(element('a', {
    className: 'shell-btn',
    href: returnHref,
    textContent: hubMode
      ? (language === 'ar' ? 'العودة' : 'חזרה')
      : (language === 'ar' ? 'مساحة العمل' : 'למרחב העבודה'),
  }));
  header.append(actions);

  const main = element('main', { className: 'module-shell-main', id: 'module-shell-main' });
  root.append(header, main);
  return main;
}

export function showContentMissing(main, language) {
  const msg = language === 'ar'
    ? 'محتوى الوحدة غير متوفر بعد. ستظهر الواجهة عندما يُضاف ملف المحتوى.'
    : 'תוכן המודול עדיין לא הוגדר. הממשק יוצג כאשר יתווסף קובץ תוכן.';
  main.append(element('p', { className: 'module-scaffold', role: 'status', textContent: msg }));
}
