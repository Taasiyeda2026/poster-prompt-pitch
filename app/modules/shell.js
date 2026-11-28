import {
  MODULE_LABELS,
  approvedReturnPath,
  enabledModules,
  modulePath,
  element,
} from './contract.js';

export function mountShell(root, { program, profile, language, moduleId, registryEntry }) {
  root.replaceChildren();
  root.className = 'module-shell';

  const brand = profile.brand ?? {};
  const header = element('header', { className: 'module-shell-header' });
  const brandBlock = element('div', { className: 'module-shell-brand' }, [
    element('img', { src: brand.logo ?? '', alt: '' }),
    element('div', {}, [
      element('strong', { textContent: brand.title ?? program }),
      element('small', { textContent: brand.subtitle ?? '' }),
    ]),
  ]);
  header.append(brandBlock);

  const nav = element('nav', { className: 'module-shell-nav', ariaLabel: 'מודולי התוכנית' });
  for (const id of enabledModules(profile)) {
    const labels = MODULE_LABELS[id] ?? { he: id };
    const link = element('a', {
      href: modulePath(program, id),
      textContent: labels[language] ?? labels.he,
    });
    if (id === moduleId) link.setAttribute('aria-current', 'page');
    nav.append(link);
  }
  header.append(nav);

  const actions = element('div', { className: 'module-shell-actions' });
  if (profile.translations) {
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
  const returnPath = approvedReturnPath(registryEntry?.returnPath ?? profile.navigation?.returnPath);
  actions.append(element('a', {
    className: 'shell-btn',
    href: returnPath,
    textContent: language === 'ar' ? 'العودة' : 'חזרה',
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