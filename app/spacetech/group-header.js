import { moduleUrl } from '../core/base-path.js';
import { element } from '../modules/contract.js';

const labels = {
  he: { research: 'שאלות חקר', poster: 'פוסטר חקר', prompt: 'פרומפט', pitch: 'פיץ׳', hub: 'בית', nav: 'מודולי SpaceTech', error: 'השמירה נכשלה. נסו שוב לפני המעבר.' },
  ar: { research: 'أسئلة البحث', poster: 'ملصق البحث', prompt: 'الموجّه', pitch: 'العرض', hub: 'الرئيسية', nav: 'وحدات SpaceTech', error: 'تعذّر الحفظ. حاولوا مرة أخرى قبل الانتقال.' },
};
export const groupModules = ['research', 'poster', 'prompt', 'pitch'];
const icons = { research: '⌕', poster: '▤', prompt: '✦', pitch: '▸', hub: '⌂' };
const stylesheet = new URL('./group-header.css', import.meta.url).href;

export function groupModuleUrl(moduleId, language) {
  const url = new URL(moduleUrl('spacetech', moduleId), location.href);
  url.searchParams.set('mode', 'cloud');
  url.searchParams.set('lang', language);
  return url;
}

export function groupGateUrl(moduleId, language) {
  const url = groupModuleUrl('hub', language);
  url.searchParams.set('open', moduleId);
  return url;
}

export function mountGroupHeader({ before, active, language, flush, switchLanguage }) {
  if (!document.querySelector('link[data-spacetech-header]')) {
    const link = element('link', { rel: 'stylesheet', href: stylesheet });
    link.dataset.spacetechHeader = '';
    document.head.append(link);
  }
  const header = element('div', { className: 'spacetech-group-header', role: 'banner', dir: 'rtl' });
  const message = element('p', { className: 'spacetech-header-error', role: 'alert', hidden: true });
  let navigating = false;

  async function guarded(action) {
    if (navigating) return;
    navigating = true;
    message.hidden = true;
    header.setAttribute('aria-busy', 'true');
    try {
      if (await flush?.() === false) throw new Error('unsaved');
      await action();
    } catch {
      message.textContent = labels[language].error;
      message.hidden = false;
    } finally {
      header.removeAttribute('aria-busy');
      navigating = false;
    }
  }

  function connect(link, url) {
    link.addEventListener('click', event => {
      event.preventDefault();
      guarded(() => location.assign(url.href));
    });
    return link;
  }

  function linkContents(id, copy) {
    const icon = element('span', { className: 'spacetech-header-icon', ariaHidden: 'true', textContent: icons[id] });
    return [icon, element('span', { textContent: copy[id] })];
  }

  function render() {
    header.lang = language;
    const copy = labels[language];
    const logo = element('img', {
      src: new URL('./TAASIYEDA.png', import.meta.url).href,
      alt: language === 'ar' ? 'تاعسيداع' : 'תעשיידע',
      width: 32,
      height: 32,
    });
    const brand = element('div', { className: 'spacetech-header-brand' }, [logo, element('strong', { textContent: 'SpaceTech' })]);
    const nav = element('nav', { className: 'spacetech-header-nav', ariaLabel: copy.nav });
    for (const id of groupModules) {
      const url = groupModuleUrl(id, language);
      const link = connect(element('a', { href: url.href }, linkContents(id, copy)), url);
      if (id === active) link.setAttribute('aria-current', 'page');
      nav.append(link);
    }
    const toggle = element('button', {
      type: 'button',
      textContent: language === 'ar' ? 'עברית' : 'العربية',
      lang: language === 'ar' ? 'he' : 'ar',
    });
    toggle.addEventListener('click', () => guarded(() => {
      const next = language === 'ar' ? 'he' : 'ar';
      if (switchLanguage) return switchLanguage(next);
      location.assign(groupModuleUrl(active, next).href);
    }));
    const home = groupModuleUrl('hub', language);
    header.replaceChildren(brand, nav, element('div', { className: 'spacetech-header-actions' }, [
      toggle, connect(element('a', { href: home.href }, linkContents('hub', copy)), home),
    ]), message);
  }
  render();
  before.before(header);
  document.body.classList.add('spacetech-has-group-header');
  const syncHeight = () => document.documentElement.style.setProperty('--spacetech-header-height', header.offsetHeight + 'px');
  const observer = new ResizeObserver(syncHeight);
  observer.observe(header);
  syncHeight();

  return {
    update(moduleId, lang) {
      active = moduleId;
      language = lang;
      render();
    },
    navigate(url) {
      guarded(() => location.assign(url));
    },
    remove() {
      observer.disconnect();
      header.remove();
      document.body.classList.remove('spacetech-has-group-header');
      document.documentElement.style.removeProperty('--spacetech-header-height');
    },
  };
}
