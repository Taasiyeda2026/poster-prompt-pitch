import { loadGroupSession } from '../core/cloud/group-session.js';
import { openBiomimicryResearch, openPortzotActivity } from '../core/cloud/sandbox-handoff.js';
import { moduleUrl } from '../core/base-path.js';
import { element } from '../modules/contract.js';

const labels = {
  he: { research: 'שאלות חקר', product: 'הגדרת המוצר', poster: 'פוסטר חקר', prompt: 'פרומפט', pitch: 'פיץ׳', hub: 'בית', nav: 'מודולי SpaceTech', error: 'השמירה נכשלה. נסו שוב לפני המעבר.' },
  ar: { research: 'أسئلة البحث', product: 'تحديد المنتج', poster: 'ملصق البحث', prompt: 'الموجّه', pitch: 'العرض الموجز', hub: 'الرئيسية', nav: 'وحدات SpaceTech', error: 'تعذّر الحفظ. حاولوا مرة أخرى قبل الانتقال.' },
};
export const elementaryLessons = {
  he: { research: 'חקר הטבע', product: 'אפיון מוצר', prompt: 'יצירת הדמיה', poster: 'פוסטר חקר', pitch: 'פיץ׳ ופרזנטציה' },
  ar: { research: 'بحث الطبيعة', product: 'توصيف المنتج', prompt: 'إنشاء تصوّر', poster: 'ملصق البحث', pitch: 'العرض الموجز والتقديم' },
};
export const groupModules = ['research', 'prompt', 'poster', 'pitch', 'presentation'];
const icons = { research: '⌕', poster: '▤', prompt: '✦', pitch: '▸', hub: '⌂' };
const stylesheet = new URL('./group-header.css', import.meta.url).href;

export function groupModuleUrl(moduleId, language, program = 'spacetech') {
  const practice = program === 'biomimicry-elementary' && moduleId === 'presentation';
  const url = new URL(moduleUrl(program, practice ? 'pitch' : moduleId), location.href);
  if (practice) url.searchParams.set('activity', 'presentation');
  url.searchParams.set('mode', 'cloud');
  url.searchParams.set('lang', language);
  return url;
}

export function groupGateUrl(moduleId, language, program = 'spacetech') {
  const url = groupModuleUrl('hub', language, program);
  url.searchParams.set('open', moduleId);
  return url;
}

export function mountGroupHeader({ before, active, language, flush, switchLanguage, program = 'spacetech', brandName = 'SpaceTech', brandNameArabic, groupTitle = '', modules = groupModules, projectLinks }) {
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
      const session = ['biomimicry-elementary', 'portzot-derech'].includes(program) && url.origin !== location.origin
        ? loadGroupSession(program) : null;
      if (!session?.session) {
        guarded(() => location.assign(url.href));
        return;
      }
      try {
        const open = program === 'portzot-derech' ? openPortzotActivity : openBiomimicryResearch;
        open(url.href, session, flush);
      } catch {
        message.textContent = language === 'ar' ? 'يرجى السماح بالنوافذ المنبثقة لفتح أسئلة البحث.' : 'יש לאפשר חלונות קופצים בדפדפן כדי לפתוח את שאלות החקר.';
        message.hidden = false;
      }
    });
    return link;
  }

  function linkContents(id, copy) {
    const icon = element('span', { className: 'spacetech-header-icon', ariaHidden: 'true', textContent: icons[id] || '▣' });
    return [icon, element('span', { textContent: copy[id] })];
  }

  function render() {
    header.lang = language;
    const courseName = language === 'ar' ? brandNameArabic ?? brandName : brandName;
    const copy = { ...labels[language], presentation: language === 'ar' ? 'عرض الشرائح' : 'פרזנטציה', nav: labels[language].nav.replace('SpaceTech', courseName) };

    const logo = element('img', {
      src: new URL('./TAASIYEDA.png', import.meta.url).href,
      alt: language === 'ar' ? 'تاعسيداع' : 'תעשיידע',
      width: 32,
      height: 32,
    });
    const brandText = groupTitle
      ? element('div', { className: 'spacetech-header-brand-copy' }, [
        element('strong', { textContent: courseName }),
        element('small', { className: 'spacetech-header-group-title', textContent: groupTitle }),
      ])
      : element('strong', { textContent: courseName });
    const brand = element('div', { className: 'spacetech-header-brand' }, [logo, brandText]);
    const nav = element('nav', { className: 'spacetech-header-nav', ariaLabel: copy.nav });
    const elementary = program === 'biomimicry-elementary';
    const steps = elementary
      ? Object.keys(elementaryLessons.he).filter(id => modules.includes(id))
      : groupModules.filter(id => modules.includes(id) || (program === 'portzot-derech' && id === 'research'));
    if (elementary) Object.assign(copy, elementaryLessons[language]);
    nav.dataset.moduleCount = String(steps.length);
    for (const id of steps) {
      const url = projectLinks?.(id, language) ?? groupModuleUrl(id, language, program);
      const link = connect(element('a', { href: url.href }, linkContents(id, copy)), url);
      if (id === active || (elementary && active === 'presentation' && id === 'pitch')) link.setAttribute('aria-current', 'page');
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
      location.assign(groupModuleUrl(active, next, program).href);
    }));
    const home = groupModuleUrl('hub', language, program);
    const actions = element('div', { className: 'spacetech-header-actions' }, [toggle]);
    if (active === 'hub') {
      // The hub already presents every destination with its progress.
      header.replaceChildren(brand, element('div'), actions, message);
    } else {
      actions.append(connect(element('a', { href: home.href }, linkContents('hub', copy)), home));
      header.replaceChildren(brand, nav, actions, message);
    }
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
