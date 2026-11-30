import { groupModules, groupModuleUrl, mountGroupHeader } from '../spacetech/group-header.js';
import { applyCourseUiTheme, parseAppRoute, moduleUrl } from './base-path.js';
import { MODULE_LABELS, enabledModules, modulePath, element } from '../modules/contract.js';
import { mountShell } from '../modules/shell.js';
import {
  clearGroupSession,
  loadGroupSession,
  withSessionParams,
  clearStaffSession,clearStaffModuleContext,
} from './cloud/group-session.js';
import {
  bindExistingSession,
  createModuleCloudApi,
  resumeWithCode,
} from './cloud/module-cloud.js';
import { startBoundSession } from './cloud/bound-session.js';
import { staffSessionScope } from './cloud/dashboard-login.js';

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

function moduleHref(program, id, language, cloud) {
  if (program === 'spacetech' && cloud) {
    const url = groupModuleUrl(id, language);
    return url.pathname + url.search;
  }
  if (id === 'poster') {
    const url = new URL(moduleUrl(program, 'poster'), location.origin);
    if (language === 'ar') url.searchParams.set('lang', 'ar');
    if (cloud) url.searchParams.set('mode', 'cloud');
    if(new URLSearchParams(location.search).get('actor')==='staff')url.searchParams.set('actor','staff');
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
      href: moduleHref(program, id, language, true),
    });
    card.append(element('strong', {
      textContent: labels[language] ?? labels.he,
    }));
    const done = progress?.[id];
    card.append(element('small', {
      textContent: done
        ? (language === 'ar' ? 'هناك محتوى محفوظ' : 'יש תוכן שמור')
        : (language === 'ar' ? 'لم يبدأ بعد' : 'טרם התחילו'),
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

function renderLogin(main, { language, onSubmit, errorText, compact, createUrl }) {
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
  form.addEventListener('submit', event => {
    event.preventDefault();
    const code = form.querySelector('input')?.value?.trim() || '';
    onSubmit(code);
  });
  const field = element('div', { className: 'module-field' });
  field.append(element('label', {
    htmlFor: 'group-code',
    textContent: language === 'ar' ? 'رمز المجموعة' : 'קוד הקבוצה',
  }));
  field.append(element('input', {
    id: 'group-code',
    inputMode: 'numeric',
    pattern: '[1-9][0-9]{5}',
    maxLength: 6,
    required: true,
    dir: 'ltr',
    autocomplete: 'one-time-code',
  }));
  form.append(field);
  form.append(element('button', {
    type: 'submit',
    className: 'shell-btn',
    textContent: language === 'ar' ? 'دخول' : 'כניסה',
  }));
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
  const profile = await readJson('programs/' + entry.profile);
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
    invalid: language === 'ar' ? 'تحققوا من الرمز وحاولوا مجددًا.' : 'בדקו את הקוד ונסו שוב.',
  };

  let groupHeader;
  let hubLifecycle;
  const originalHeader = shellRoot.querySelector('.module-shell-header');
  async function showWorkspace(binding) {
    shellRoot.classList.remove('spacetech-group-login');
    const requested = params.get('open');
    if (program === 'spacetech' && groupModules.includes(requested)) {
      location.replace(groupModuleUrl(requested, language).href);
      return;
    }
    if (program !== 'spacetech' && studentModules(profile).includes(requested)) {
      location.replace(moduleHref(program, requested, language, true));
      return;
    }
    if (!binding.fromStaff&&(program === 'spacetech' || profile.studentWorkspace?.sharedGroupCode)) {
      originalHeader.hidden = true;
      groupHeader = mountGroupHeader({ before: main, active: 'hub', language,program,brandName:profile.brand.title.split('|')[0].trim(),modules:studentModules(profile) });
    }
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
      progress: cloud.progress(),
      async onLogout() {
        await hubLifecycle?.lock('exit');
      },
    });
    hubLifecycle?.stop();
    hubLifecycle=startBoundSession({
      scope:binding.fromStaff?staffSessionScope(binding.access.bearer):`${program}:${binding.poster.id}`,
      request:action=>cloud.sessionRequest(action),
      getLanguage:()=>language,
      onLock:async()=>{
        const ending=cloud.sessionRequest('session_end').catch(()=>{});
        clearGroupSession(program);
        if(binding.fromStaff){
          clearStaffSession({requireReauth:true});clearStaffModuleContext(program);
          await Promise.race([ending,new Promise(resolve=>setTimeout(resolve,1500))]);
          const url=new URL(moduleUrl(program,'poster'),location.origin);
          url.search=new URLSearchParams({view:'management',lang:language});
          location.replace(url.href);return;
        }
        await Promise.race([ending,new Promise(resolve=>setTimeout(resolve,1500))]);
        showLogin(messages.denied);
      },
    });
  }

  function showLogin(errorText = '') {
    hubLifecycle?.stop();hubLifecycle=null;
    groupHeader?.remove();
    groupHeader = null;
    originalHeader.hidden = false;
    if (program === 'spacetech' || profile.studentWorkspace?.sharedGroupCode) shellRoot.classList.add('spacetech-group-login');
    renderLogin(main, {
      language,
      compact: program === 'spacetech' || Boolean(profile.studentWorkspace?.sharedGroupCode),
      createUrl: profile.modules?.poster ? (() => { const url = program === 'spacetech' ? groupModuleUrl('poster', language) : new URL(moduleHref(program, 'poster', language, true), location.origin); url.searchParams.set('view', 'create'); return url.href; })() : null,
      errorText,
      async onSubmit(code) {
        try {
          status.hidden = false;
          status.textContent = language === 'ar' ? 'جارٍ الدخول…' : 'מתחברים…';
          const binding = await resumeWithCode(program, code);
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
    // Student hub never reuses leftover instructor staff context.
    const explicitStaff=params.get('actor')==='staff';
    const existing = await bindExistingSession(program, { allowStaff: explicitStaff,requireStaff:explicitStaff });
    if (existing) await showWorkspace(existing);
    else showLogin();
  } catch {
    clearGroupSession(program);
    showLogin(messages.denied);
  }
  document.documentElement.dataset.ready = 'true';
  window.addEventListener('pagehide',()=>hubLifecycle?.stop());
}

start().catch(error => {
  console.error(error);
  status.textContent = 'לא הצלחנו לטעון את מרכז המודולים.';
});
