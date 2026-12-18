import { existingProposal, mountResearchGroup, proposalFields, researchGroupForPoster, researchGroupRequest } from './cloud/research-group.js';
import { elementaryLessons } from '../spacetech/group-header.js';
import { loadProgramProfile } from './program-profile.js';
import { groupModules, groupModuleUrl, mountGroupHeader } from '../spacetech/group-header.js';
import { applyCourseUiTheme, appBasePath, parseAppRoute, moduleUrl, projectModuleUrl } from './base-path.js';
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
  for (const id of enabled) {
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
    if (program === 'portzot-derech') {
      const url = new URL('https://portzot-derech.org/poster-builder/?workspace=1');
      url.searchParams.set('lang',language);
      return url.href;
    }
    const url = new URL(moduleUrl(program, 'poster'), location.origin);
    if (language === 'ar') url.searchParams.set('lang', 'ar');
    if (cloud) url.searchParams.set('mode', 'cloud');
    return url.pathname + url.search;
  }
  const path = modulePath(program, id);
  return cloud ? withSessionParams(path, language) : path + (language === 'ar' ? '?lang=ar' : '');
}

// Step icons (stroke only, 24x24). The label and the status carry the meaning; icons are decorative.
const STEP_ICONS = {
  poster: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  research: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/>',
  product: '<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  prompt: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 9"/>',
  presentation: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  pitch: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
};

// Programs without per-stage completion flags: a poster is "in progress" only once something was
// actually written or uploaded (a freshly created group has revision 1 but no content), and
// "completed" only when it was submitted.
function posterHasContent(poster) {
  const state = poster?.state ?? {};
  const hasValue = value => (typeof value === 'string' ? value.trim() !== '' : Boolean(value));
  return Object.values(state.values ?? {}).some(hasValue) || Object.keys(state.media ?? {}).length > 0;
}

function stepStatus(value) {
  // 'completed' | 'in_progress' | 'not_started' from project workspaces; true/false elsewhere.
  if (value === 'completed') return 'completed';
  if (value === 'in_progress' || value === true) return 'in_progress';
  return 'not_started';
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
  main.classList.add('hub-workspace');
  const arabic = language === 'ar';
  main.append(element('h1', {
    textContent: arabic ? 'مساحة عمل المجموعة' : 'מרחב העבודה הקבוצתי',
  }));
  main.append(element('p', { className: 'module-shell-status hub-meta' }, [
    element('strong', { className: 'hub-project', textContent: groupTitle || (arabic ? 'مجموعة بدون اسم' : 'קבוצה ללא שם') }),
    code ? element('span', { className: 'hub-code', textContent: `${arabic ? 'الرمز' : 'קוד'}: ${code}` }) : null,
  ]));

  const statusText = {
    completed: arabic ? 'مكتمل' : 'הושלם',
    in_progress: arabic ? 'قيد العمل' : 'בתהליך',
    not_started: arabic ? 'لم يبدأ' : 'טרם החל',
  };
  const ids = studentModules(profile);
  const suggested = ids.find(id => stepStatus(progress?.[id]) === 'in_progress')
    ?? ids.find(id => stepStatus(progress?.[id]) === 'not_started');
  const counts = { completed: 0, in_progress: 0, not_started: 0 };
  const list = element('nav', { className: 'module-card-grid hub-steps', ariaLabel: arabic ? 'المراحل' : 'שלבי העבודה' });
  list.style.setProperty('--hub-steps', String(ids.length));
  for (const id of ids) {
    const labels = MODULE_LABELS[id] ?? { he: id };
    const state = stepStatus(progress?.[id]);
    counts[state] += 1;
    const label = program === 'biomimicry-elementary' ? (elementaryLessons[language]?.[id] ?? labels[language] ?? labels.he) : (labels[language] ?? labels.he);
    const card = element('a', {
      className: 'module-card hub-step',
      href: moduleHref(program, id, language, true, profile),
    });
    card.dataset.step = id;
    card.dataset.status = state;
    const icon = element('span', { className: 'hub-step-icon' });
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${STEP_ICONS[id] ?? STEP_ICONS.poster}</svg>`;
    card.append(
      icon,
      element('strong', { className: 'hub-step-name', textContent: label }),
      element('small', { className: 'hub-step-status', textContent: statusText[state] }),
    );
    if (id === suggested) {
      card.dataset.suggested = 'true';
      card.append(element('small', {
        className: 'hub-step-next',
        textContent: arabic ? 'الخطوة التالية' : 'השלב הבא',
      }));
    }
    list.append(card);
  }
  main.append(list);

  // Progress is computed from the same completion data the cards use.
  const total = ids.length;
  const meter = element('div', { className: 'hub-progress' });
  meter.setAttribute('role', 'progressbar');
  meter.setAttribute('aria-valuemin', '0');
  meter.setAttribute('aria-valuemax', String(total));
  meter.setAttribute('aria-valuenow', String(counts.completed));
  meter.setAttribute('aria-valuetext', `${counts.completed}/${total}`);
  meter.setAttribute('aria-label', arabic ? 'التقدم في المراحل' : 'התקדמות בשלבים');
  const track = element('span', { className: 'hub-progress-track' });
  for (const id of ids) track.append(element('span', { className: 'hub-progress-seg' }));
  [...track.children].forEach((segment, index) => { segment.dataset.status = stepStatus(progress?.[ids[index]]); });
  meter.append(
    track,
    element('span', {
      className: 'hub-progress-text',
      textContent: arabic
        ? `${counts.completed} مكتملة · ${counts.in_progress} قيد العمل · ${counts.not_started} لم تبدأ`
        : `${counts.completed} הושלמו · ${counts.in_progress} בתהליך · ${counts.not_started} טרם החלו`,
    }),
  );
  main.append(meter);

  const actions = element('div', { className: 'module-toolbar-row' });
  const logout = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: arabic ? 'خروج من المجموعة' : 'יציאה מהקבוצה',
  });
  logout.addEventListener('click', onLogout);
  actions.append(logout);
  main.append(actions);
}

function renderLogin(main, { language, onSubmit, errorText, compact, createUrl, entry, allowPastedLink, incomingCode }) {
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
    value: incomingCode || '',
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
  if (profile.projectWorkspace?.enabled || new URLSearchParams(location.search).get('mode') === 'cloud') {
    recheckProjectPageAfterBack(shellRoot);
  }
  await applyCourseUiTheme(profile);
  const params = new URLSearchParams(location.search);
  const fromBridge = new URLSearchParams(location.hash.slice(1)).get('code') ?? '';
  let incomingCode = /^[1-9][0-9]{5}$/.test(fromBridge) ? fromBridge : '';
  if (incomingCode) history.replaceState(history.state, '', location.pathname + location.search);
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
  async function showWorkspace(binding, edit = null) {
    shellRoot.classList.remove('spacetech-group-login');
    const request = (action, data) => researchGroupRequest(action, { id: binding.poster.id, ...data }, binding.access);
    const research = binding.poster.sandbox ? null : await researchGroupForPoster(profile, binding.poster.id, binding.access);
    const required = research?.linked && program!=='portzot-derech' ? proposalFields(profile, research) : [];
    const complete = required.every(field => research.proposal[field.key]?.trim());
    const step = research?.linked && (edit || (!research.members.length ? 'roster' : !complete ? 'proposal' : null));
    if (step) {
      groupHeader?.remove();
      groupHeader = null;
      originalHeader.hidden = false;
      main.replaceChildren();
      mountResearchGroup(main, {
        profile, group: research, language, step,
        initial: existingProposal(profile, binding.poster.state.values),
        save: data => request('save', data),
        onDone: () => showWorkspace(binding, step === 'roster' && !complete ? 'proposal' : null),
      });
      const leave = element('button', { type:'button', className:'shell-btn',
        textContent: language === 'ar' ? 'العودة إلى مساحة البحث' : 'חזרה למרחב החקר' });
      leave.addEventListener('click', () => {
        location.assign(new URL(appBasePath(), location.origin));
      });
      main.append(leave);
      return;
    }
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
      groupTitle: research?.linked
        ? research.name || (language === 'ar' ? 'المجموعة ' : 'קבוצה ') + research.number
        : cloud.groupTitle,
      code: cloud.code || loadGroupSession(program)?.code || '',
      progress: profile.projectWorkspace?.enabled ? Object.fromEntries(studentModules(profile).map(id => {
        if (id === 'poster') {
          return [id, binding.poster.submittedAt ? 'completed' : (binding.poster.revision ? 'in_progress' : 'not_started')];
        }
        const entry = binding.poster.state.modules?.[id];
        return [id, entry?.status ?? (entry ? 'in_progress' : 'not_started')];
      })) : {
        ...cloud.progress(),
        poster: binding.poster?.submittedAt ? 'completed' : (posterHasContent(binding.poster) ? 'in_progress' : 'not_started'),
      },
      async onLogout() {
        const active = loadGroupSession(program);
        removeSandboxBanner();
        await endGroupSession(program, active);
        showLogin();
      },
    });
    if (research?.linked) {
      const actions = main.querySelector('.module-toolbar-row');
      if (program==='portzot-derech') {
        const cardUrl = new URL('https://portzot-derech.org/steps/prd-card.html');
        cardUrl.searchParams.set('lang',language);
        actions.prepend(element('a',{className:'shell-btn',href:cardUrl.href,
          textContent:language==='ar' ? 'بطاقة التوصيف' : 'כרטיס האפיון'}));
      }
      for (const [id, label] of [
        ['roster', language === 'ar' ? 'أعضاء المجموعة' : 'חברי הקבוצה'],
        ...(program==='portzot-derech' ? [] : [['proposal', language === 'ar' ? 'فكرتنا – التوصيف الأولي' : 'הרעיון שלנו – אפיון ראשוני']]),
      ]) {
        const button = element('button', { type: 'button', className: 'shell-btn', textContent: label });
        button.addEventListener('click', async () => {
          button.disabled = true;
          try { await showWorkspace(binding,id); }
          catch { button.disabled = false; status.hidden = false; status.textContent = messages.network; }
        });
        actions.prepend(button);
      }
      if (research.feedback) actions.before(element('p', { textContent: research.feedback }));
    }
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
      incomingCode,
      compact: program === 'spacetech' || Boolean(profile.studentWorkspace?.sharedGroupCode),
      createUrl: studentModules(profile).includes('poster') ? (() => { const url = program === 'spacetech' ? groupModuleUrl('poster', language) : new URL(moduleHref(program, 'poster', language, true, profile), location.origin); url.searchParams.set('view', 'create'); if (profile.projectWorkspace?.enabled) url.searchParams.set('from', 'hub'); return url.href; })() : null,
      errorText,
      async onSubmit(code, shortLink) {
        try {
          status.hidden = false;
          status.textContent = language === 'ar' ? 'جارٍ الدخول…' : 'מתחברים…';
          const credentials = profile.projectWorkspace?.enabled && !entry
            ? parseGroupEntry(code, shortLink, new URL(moduleUrl(program, 'hub'), location.href))
            : { code, entry };
          const binding = await resumeWithCode(program, credentials.code, credentials.entry);
          incomingCode = '';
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

  function showUnavailable() {
    groupHeader?.remove();
    groupHeader = null;
    originalHeader.hidden = false;
    shellRoot.classList.remove('spacetech-group-login');
    main.replaceChildren();
    main.append(element('h1', {
      textContent: language === 'ar' ? 'مساحة البحث غير متاحة بعد' : 'מרחב החקר טרם נפתח',
    }));
    main.append(element('p', {
      className: 'module-shell-status',
      role: 'status',
      textContent: language === 'ar'
        ? 'مساحة البحث لهذا البرنامج لم تُفتح لدخول الطلاب بعد.'
        : 'מרחב החקר של קורס זה טרם נפתח לכניסת תלמידים.',
    }));
    const homeUrl = new URL(appBasePath(), location.origin);
    homeUrl.searchParams.set('lang', language);
    main.append(element('a', {
      className: 'shell-btn',
      href: homeUrl.href,
      textContent: language === 'ar' ? 'العودة إلى جميع البرامج' : 'חזרה לכל הקורסים',
    }));
  }

  try {
    // Receive admin sandbox handoff (single-use postMessage, no tokens in URL) before binding.
    await receiveSandboxHandoff(program);
    // Student hub never reuses leftover instructor staff context.
    const linkedGroup = new URLSearchParams(location.hash.slice(1)).has('group');
    const existing = linkedGroup || incomingCode ? null : await bindExistingSession(program, { allowStaff: false });
    if (existing) await showWorkspace(existing);
    else if (entry.publicEntry !== true) showUnavailable();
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
