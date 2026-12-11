import { elementaryLessons } from '../spacetech/group-header.js';
import { loadProgramProfile } from './program-profile.js';
import { groupModules, groupModuleUrl, mountGroupHeader } from '../spacetech/group-header.js';
import { applyCourseUiTheme, parseAppRoute, moduleUrl, projectModuleUrl } from './base-path.js';
import { MODULE_LABELS, enabledModules, modulePath, element } from '../modules/contract.js';
import { parseGroupEntry, recheckProjectPageAfterBack } from './cloud/biomimicry-project.js';
import { mountShell } from '../modules/shell.js';
import {
  clearGroupSession,
  endGroupSession,
  loadGroupSession,
  withSessionParams,
} from './cloud/group-session.js';
import {
  bindExistingSession,
  createModuleCloudApi,
  resumeWithCode,
} from './cloud/module-cloud.js';
import {
  mountSandboxBanner,
  openBiomimicrySandboxResearch,
  receiveSandboxHandoff,
  removeSandboxBanner,
} from './cloud/sandbox-handoff.js';

const status = document.getElementById('hub-status');
const shellRoot = document.getElementById('module-shell');

async function readJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Missing configuration: ' + path);
  return response.json();
}

function studentModules(profile) {
  // Student workspace order for SpaceTech: research, poster, prompt, pitch.
  const preferred = profile.studentWorkspace?.modules ?? groupModules;
  const enabled = new Set(enabledModules(profile));
  const ordered = preferred.filter(id => enabled.has(id));
  for (const id of enabledModules(profile)) {
    if (!ordered.includes(id) && (id !== 'presentation' || profile.program === 'premium')) ordered.push(id);
  }
  return ordered;
}

function moduleHref(program, id, language, cloud, profile) {
  const external = projectModuleUrl(profile, id, language);
  if (external) return external.href;
  if (program === 'spacetech' && cloud) {
    const url = groupModuleUrl(id, language);
    return url.pathname + url.search;
  }
  if (id === 'poster') {
    const url = new URL(moduleUrl(program, 'poster'), location.origin);
    if (language === 'ar') url.searchParams.set('lang', 'ar');
    if (cloud) url.searchParams.set('mode', 'cloud');
    return url.pathname + url.search;
  }
  const path = modulePath(program, id);
  return cloud ? withSessionParams(path, language) : path + (language === 'ar' ? '?lang=ar' : '');
}

function renderWorkspace(main, {
  program,
  profile,
  language,
  groupTitle,
  code,
  progress,
  onLogout,
}) {
  main.replaceChildren();
  main.append(element('h1', {
    textContent: language === 'ar' ? 'مساحة عمل المجموعة' : 'מרחב העבודה הקבוצתי',
  }));
  const meta = element('p', {
    className: 'module-shell-status',
    textContent: [
      groupTitle || (language === 'ar' ? 'مجموعة بدون اسم' : 'קבוצה ללא שם'),
      code ? `${language === 'ar' ? 'الرمز' : 'קוד'}: ${code}` : '',
    ].filter(Boolean).join(' · '),
  });
  main.append(meta);

  const list = element('nav', { className: 'module-card-grid', ariaLabel: 'מודולים' });
  for (const id of studentModules(profile)) {
    const labels = MODULE_LABELS[id] ?? { he: id };
    const card = element('a', {
      className: 'module-card',
      href: moduleHref(program, id, language, true, profile),
    });
    card.append(element('strong', {
      textContent: program === 'biomimicry-elementary' ? (elementaryLessons[language]?.[id] ?? labels[language] ?? labels.he) : (labels[language] ?? labels.he),
    }));
    const done = progress?.[id];
    const projectStatus = profile.projectWorkspace?.enabled
      ? ({
        completed: language === 'ar' ? 'مكتمل' : 'הושלם',
        in_progress: language === 'ar' ? 'قيد العمل' : 'בתהליך',
        not_started: language === 'ar' ? 'لم يبدأ' : 'טרם החל',
      })[done]
      : null;
    card.append(element('small', {
      textContent: projectStatus ?? (done
        ? (language === 'ar' ? 'هناك محتوى محفوظ' : 'יש תוכן שמור')
        : (language === 'ar' ? 'لم يبدأ بعد' : 'טרם התחילו')),
    }));
    list.append(card);
  }
  main.append(list);

  const actions = element('div', { className: 'module-toolbar-row' });
  const logout = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: language === 'ar' ? 'خروج من المجموعة' : 'יציאה מהקבוצה',
  });
  logout.addEventListener('click', onLogout);
  actions.append(logout);
  main.append(actions);
}

function renderLogin(main, { language, onSubmit, errorText, compact, createUrl, entry, allowPastedLink }) {
  main.replaceChildren();
  main.append(element('h1', {
    textContent: language === 'ar' ? 'دخول المجموعة' : 'כניסת קבוצה',
  }));
  main.append(element('p', {
    className: 'module-shell-status',
    textContent: compact
      ? (language === 'ar' ? 'أدخلوا رمز المجموعة للدخول.' : 'הזינו את קוד הקבוצה כדי להיכנס.')
      : (language === 'ar'
        ? 'أدخلوا رمز المجموعة للوصول إلى وحدات البحث والملصق والموجه والعرض.'
        : 'הזינו את קוד הקבוצה כדי לפתוח את שאלות החקר, הפוסטר, הפרומפט והפיץ׳.'),
  }));
  const form = element('form', { className: 'module-section' });
  const field = element('div', { className: 'module-field' });
  field.append(element('label', {
    htmlFor: 'group-code',
    textContent: language === 'ar' ? 'رمز المجموعة' : 'קוד הקבוצה',
  }));
  field.append(element('input', {
    id: 'group-code',
    inputMode: 'numeric',
    pattern: allowPastedLink ? '[0-9٠-٩۰-۹]{4,6}' : entry ? '[0-9]{4}' : '[1-9][0-9]{5}',
    maxLength: entry ? 4 : 6,
    required: true,
    dir: 'ltr',
    autocomplete: 'one-time-code',
  }));
  form.append(field);
  const linkField = element('input', { type: 'text', name: 'short-link', autocomplete: 'off', dir: 'ltr', spellcheck: false });
  if (allowPastedLink && !entry) {
    const linked = element('label', { className: 'module-field', hidden: true }, [
      element('span', { textContent: language === 'ar' ? 'رابط المجموعة للرمز المختصر' : 'הקישור הקבוצתי לקוד המקוצר' }),
      linkField,
    ]);
    form.append(linked);
    field.querySelector('input').addEventListener('input', event => { linked.hidden = event.target.value.length !== 4; });
  }
  const submit = element('button', {
    type: 'submit',
    className: 'shell-btn',
    textContent: language === 'ar' ? 'دخول' : 'כניסה',
  });
  form.append(submit);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      await onSubmit(form.querySelector('#group-code').value.trim(), linkField.value);
    } finally {
      submit.disabled = false;
    }
  });
  main.append(form);
  if (createUrl) {
    const link = element('a', { className: 'shell-btn new-poster-link', href: createUrl, textContent: language === 'ar' ? 'إنشاء ملصق جديد' : 'יצירת פוסטר חדש' });
    main.append(link);
  }
  if (errorText) {
    main.append(element('p', {
      className: 'module-shell-status',
      role: 'alert',
      textContent: errorText,
    }));
  }
  form.querySelector('input')?.focus();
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
  const profile = await loadProgramProfile(program, entry, readJson);
  if (profile.projectWorkspace?.enabled) recheckProjectPageAfterBack(shellRoot);
  await applyCourseUiTheme(profile);
  const params = new URLSearchParams(location.search);
  const language = params.get('lang') === 'ar' ? 'ar' : 'he';
  document.documentElement.lang = language;
  document.documentElement.dir = 'rtl';

  status.hidden = true;
  shellRoot.hidden = false;
  const brand = profile.brand;
  const shellProfile = language === 'ar' && brand
    ? { ...profile, brand: {
      ...brand,
      title: profile.translations?.[brand.title] ?? brand.title,
      subtitle: profile.translations?.[brand.subtitle] ?? brand.subtitle,
    } }
    : profile;
  const main = mountShell(shellRoot, {
    program,
    profile: shellProfile,
    language,
    moduleId: null,
    registryEntry: entry,
    hubMode: true,
  });

  if(program!=='spacetech'&&profile.backgrounds?.length){const bg=profile.backgrounds.find(x=>!x.retired);if(bg?.image){const src=new URL(bg.image,document.baseURI);if(src.origin===location.origin)shellRoot.style.setProperty('--course-gate-artwork',`url(${JSON.stringify(src.href)})`);}}
  const messages = {
    code: language === 'ar' ? 'الرمز غير موجود أو غير متاح.' : 'הקוד לא נמצא או שאינו זמין.',
    denied: language === 'ar' ? 'لا توجد صلاحية.' : 'אין גישה.',
    network: language === 'ar' ? 'تعذر الاتصال.' : 'לא ניתן להתחבר כרגע.',
    entry_required: language === 'ar' ? 'أدخلوا رابط المجموعة مع الرمز المختصر.' : 'לקוד מקוצר צריך גם את הקישור הקבוצתי.',
    rate_limit: language === 'ar' ? 'حاولوا مجددًا بعد بضع دقائق.' : 'נסו שוב בעוד כמה דקות.',
    invalid: language === 'ar' ? 'تحققوا من الرمز وحاولوا مجددًا.' : 'בדקו את הקוד ונסו שוב.',
  };

  let groupHeader;
  const originalHeader = shellRoot.querySelector('.module-shell-header');
  async function showWorkspace(binding) {
    shellRoot.classList.remove('spacetech-group-login');
    const requested = params.get('open');
    if (program === 'spacetech' && groupModules.includes(requested)) {
      location.replace(groupModuleUrl(requested, language).href);
      return;
    }
    if (program !== 'spacetech' && studentModules(profile).includes(requested)) {
      location.replace(moduleHref(program, requested, language, true, profile));
      return;
    }
    if (program === 'spacetech' || profile.studentWorkspace?.sharedGroupCode) {
      originalHeader.hidden = true;
      groupHeader = mountGroupHeader({ before: main, active: 'hub', language,program,brandName:profile.brand.title.split('|')[0].trim(),brandNameArabic:profile.translations?.[profile.brand.title]?.split('|')[0].trim(),modules:studentModules(profile),projectLinks:(id,lang)=>projectModuleUrl(profile,id,lang) });
    }
    const isSandbox = Boolean(binding.poster?.sandbox || loadGroupSession(program)?.sandbox);
    if (isSandbox) mountSandboxBanner(language);
    else removeSandboxBanner();
    const cloud = createModuleCloudApi({
      runtime: binding.runtime,
      access: binding.access,
      poster: binding.poster,
      moduleId: 'hub',
      readOnly: binding.readOnly,
    });
    renderWorkspace(main, {
      program,
      profile,
      language,
      groupTitle: cloud.groupTitle,
      code: cloud.code || loadGroupSession(program)?.code || '',
      progress: profile.projectWorkspace?.enabled ? Object.fromEntries(studentModules(profile).map(id => {
        if (id === 'poster') {
          return [id, binding.poster.submittedAt ? 'completed' : (binding.poster.revision ? 'in_progress' : 'not_started')];
        }
        const entry = binding.poster.state.modules?.[id];
        return [id, entry?.status ?? (entry ? 'in_progress' : 'not_started')];
      })) : cloud.progress(),
      async onLogout() {
        const active = loadGroupSession(program);
        removeSandboxBanner();
        await endGroupSession(program, active);
        showLogin();
      },
    });
    if (isSandbox && program === 'biomimicry-elementary' && profile.projectWorkspace?.enabled) {
      const researchHref = projectModuleUrl(profile, 'research', language)?.href;
      if (researchHref) {
        const attach = rootEl => {
          rootEl?.querySelectorAll('a[href]').forEach(link => {
            if (link.href === researchHref) {
              link.addEventListener('click', event => {
                event.preventDefault();
                const current = loadGroupSession(program);
                if (!current?.session) return;
                try {
                  openBiomimicrySandboxResearch(researchHref, current);
                } catch {
                  alert(language === 'ar' ? 'يرجى السماح بالنوافذ المنبثقة لفتح أسئلة البحث.' : 'יש לאפשר חלונות קופצים בדפדפן כדי לפתוח את שאלות החקר.');
                }
              });
            }
          });
        };
        attach(main);
        attach(document.querySelector('.spacetech-group-header'));
      }
    }
  }

  function showLogin(errorText = '') {
    groupHeader?.remove();
    groupHeader = null;
    originalHeader.hidden = false;
    if (program === 'spacetech' || profile.studentWorkspace?.sharedGroupCode) shellRoot.classList.add('spacetech-group-login');
    const fragment = new URLSearchParams(location.hash.slice(1));
    const id = fragment.get('group'), entryKey = fragment.get('key');
    const entry = /^[a-f0-9-]{36}$/i.test(id ?? '')
      && /^[a-f0-9]{64}$/.test(entryKey ?? '') ? {id, entryKey} : null;
    renderLogin(main, {
      entry,
      allowPastedLink: Boolean(profile.projectWorkspace?.enabled),
      language,
      compact: program === 'spacetech' || Boolean(profile.studentWorkspace?.sharedGroupCode),
      createUrl: profile.modules?.poster && !profile.projectWorkspace?.enabled ? (() => { const url = program === 'spacetech' ? groupModuleUrl('poster', language) : new URL(moduleHref(program, 'poster', language, true, profile), location.origin); url.searchParams.set('view', 'create'); return url.href; })() : null,
      errorText,
      async onSubmit(code, shortLink) {
        try {
          status.hidden = false;
          status.textContent = language === 'ar' ? 'جارٍ الدخول…' : 'מתחברים…';
          const credentials = profile.projectWorkspace?.enabled && !entry
            ? parseGroupEntry(code, shortLink, new URL(moduleUrl(program, 'hub'), location.href))
            : { code, entry };
          const binding = await resumeWithCode(program, credentials.code, credentials.entry);
          if (entry) {
            const current = new URL(location.href);
            current.hash = '';
            history.replaceState(null, '', current);
          }
          status.hidden = true;
          await showWorkspace(binding);
        } catch (error) {
          status.hidden = true;
          showLogin(messages[error.message] ?? messages.network);
        }
      },
    });
  }

  try {
    // Receive admin sandbox handoff (single-use postMessage, no tokens in URL) before binding.
    await receiveSandboxHandoff(program);
    // Student hub never reuses leftover instructor staff context.
    const linkedGroup = new URLSearchParams(location.hash.slice(1)).has('group');
    const existing = linkedGroup ? null : await bindExistingSession(program, { allowStaff: false });
    if (existing) await showWorkspace(existing);
    else showLogin();
  } catch (error) {
    if (['denied', 'login'].includes(error.message)) {
      clearGroupSession(program);
      showLogin(messages.denied);
    } else {
      originalHeader.hidden = false;
      main.replaceChildren();
      main.append(element('p', {role:'status', textContent: messages.network}));
      const retry = element('button', {type:'button', className:'shell-btn',
        textContent: language === 'ar' ? 'إعادة المحاولة' : 'ניסיון חיבור מחדש'});
      retry.addEventListener('click', () => location.reload());
      main.append(retry);
    }
  }
  document.documentElement.dataset.ready = 'true';
}

start().catch(error => {
  console.error(error);
  status.textContent = 'לא הצלחנו לטעון את מרכז המודולים.';
});
