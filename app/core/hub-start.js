import { worksheetProgress, workspaceDestinations } from '../spacetech/research-schema.js';
import './poster-draft-fields.js';
import { participantNames, preparePosterRoster } from './cloud/poster-identity.js';
import { resumeResearchGroup, mountResearchGroup, researchGroupForPoster, researchGroupRequest } from './cloud/research-group.js';
import { loadProgramProfile } from './program-profile.js';
import { elementaryLessons, groupModules, groupModuleUrl, mountGroupHeader } from '../spacetech/group-header.js';
import { applyCourseUiTheme, appBasePath, parseAppRoute, moduleUrl, projectModuleUrl } from './base-path.js';
import { MODULE_LABELS, enabledModules, modulePath, element } from '../modules/contract.js';
import { parseGroupEntry, recheckProjectPageAfterBack } from './cloud/biomimicry-project.js';
import { mountShell } from '../modules/shell.js';
import {
  clearGroupSession,
  endGroupSession,
  loadGroupSession,
  moduleProgressSummary,
  withSessionParams,
} from './cloud/group-session.js';
import {
  bindExistingSession,
  createModuleCloudApi,
  resumeWithCode,
  requestCentralPoster,
} from './cloud/module-cloud.js';
import {
  mountSandboxBanner,
  openBiomimicryResearch,
  openPortzotActivity,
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
  const steps = enabledModules(profile);
  // Portzot research lives inside the original product editor.
  if (profile.program === 'portzot-derech') return ['research', ...steps.filter(id => id !== 'research')];
  if (profile.program === 'biomimicry-elementary' && steps.includes('pitch')) {
    return Object.keys(elementaryLessons.he).filter(id => steps.includes(id));
  }
  return steps;
}

function moduleHref(program, id, language, cloud, profile) {
  const external = projectModuleUrl(profile, id, language);
  if (external) return external.href;
  if ((program === 'spacetech' || (program === 'biomimicry-elementary' && id === 'presentation')) && cloud) {
    const url = groupModuleUrl(id, language, program);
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
  return Object.entries(state.values ?? {}).some(([key, value]) =>
    !/^(poster-(students|school|class)|students|studentNames|student\d+)$/.test(key) && hasValue(value)) ||
    Object.keys(state.media ?? {}).length > 0;
}

function stepStatus(value) {
  // 'completed' | 'in_progress' | 'not_started' from project workspaces; true/false elsewhere.
  if (value === 'completed') return 'completed';
  if (value === 'in_progress' || value === true) return 'in_progress';
  return 'not_started';
}

function showHubLoading(main, language) {
  const loading = element('div', { className: 'hub-loading', role: 'status' });
  loading.setAttribute('aria-live', 'polite');
  loading.append(
    element('span', { className: 'hub-loading-spinner', ariaHidden: 'true' }),
    element('span', {
      textContent: language === 'ar' ? 'جارٍ فتح مساحة المجموعة…' : 'טוענים את מרחב הקבוצה…',
    }),
  );
  main.replaceChildren(loading);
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
    code ? element('span', { className: 'hub-code', textContent: `${arabic ? 'رمز المجموعة' : 'קוד הקבוצה'}: ${code}` }) : null,
  ]));

  renderProgress(main, { program, profile, language, progress });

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

function renderProgress(main, { program, profile, language, progress }) {
  const arabic = language === 'ar';
  const statusText = {
    completed: arabic ? 'مكتمل' : 'הושלם',
    in_progress: arabic ? 'قيد العمل' : 'בתהליך',
    not_started: arabic ? 'لم يبدأ' : 'טרם החל',
  };
  const ids = studentModules(profile);
  const space = program==='spacetech';
  const stations = space ? workspaceDestinations(ids,progress.worksheet??worksheetProgress({})) : ids.map(module=>({module}));
  const labelsByStation=[
    ['זיהוי הבעיה והצורך','تحديد المشكلة والحاجة'],['חקר טכנולוגיות החלל','بحث تقنيات الفضاء'],
    ['פיתוח רעיונות ובחירה','تطوير الأفكار والاختيار'],['אפיון ותכנון הפתרון','توصيف الحل وتخطيطه'],
    ['בדיקה, משוב ושיפור','الفحص والملاحظات والتحسين'],['סיכום הפתרון','تلخيص الحل'],
    ['הכנת תוכן הפוסטר','إعداد محتوى الملصق'],['המחשה ושילוב בפוסטר','إنشاء التصوّر ودمجه في الملصق'],
    ['פיץ׳ וחלוקת תפקידים','العرض وتوزيع الأدوار'],['קתימב״ה ותרגול ההצגה','مهارات التقديم والتدريب']
  ];
  const suggested = ids.find(id => stepStatus(progress?.[id]) === 'in_progress')
    ?? ids.find(id => stepStatus(progress?.[id]) === 'not_started');
  const counts = { completed: 0, in_progress: 0, not_started: 0 };
  const list = element('nav', { className: 'module-card-grid hub-steps', ariaLabel: arabic ? 'المراحل' : 'שלבי העבודה' });
  list.style.setProperty('--hub-steps', String(space?5:ids.length));
  const states=[];
  for (const station of stations) {
    const id=station.module;
    const labels = MODULE_LABELS[id] ?? { he: id };
    const size=station.last-station.first+1;
    const state = station.section ? (station.complete===size?'completed':station.answered?'in_progress':'not_started') : stepStatus(progress?.[id]);
    states.push(state);
    counts[state] += 1;
    const label = program === 'biomimicry-elementary'
      ? elementaryLessons[language][id] : labels[language] ?? labels.he;
    const card = element('a', {
      className: 'module-card hub-step',
      href: moduleHref(program, id, language, true, profile),
    });
    if(space){
      card.dataset.station=String(station.station);
      if(station.section){
        const url=new URL(card.href);
        url.searchParams.set('lesson',station.lesson);
        url.searchParams.set('station',station.station);
        if(station.answered && station.resume)url.searchParams.set('resume','1');
        card.href=url.href;
        card.dataset.questions=String(size);
        card.dataset.answered=String(station.answered);
      }
      card.append(element('small',{textContent:String(station.station).padStart(2,'0')+' · '+(arabic?'اللقاء ':'מפגש ')+station.lesson}));
    }
    card.dataset.step = id;
    card.dataset.status = state;
    const icon = element('span', { className: 'hub-step-icon' });
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${STEP_ICONS[id] ?? STEP_ICONS.poster}</svg>`;
    card.append(
      icon,
      element('strong', { className: 'hub-step-name', textContent: space?labelsByStation[station.station-1][arabic?1:0]:label }),
      element('small', { className: 'hub-step-status', textContent: card.dataset.questions
        ? statusText[state]+' · '+station.complete+'/'+size
        : statusText[state] }),
    );
    if (program === 'biomimicry-elementary') {
      const meeting = {research:7, product:8, prompt:8, poster:9, pitch:10}[id];
      card.append(element('small', { textContent: (arabic ? 'اللقاء ' : 'מפגש ') + meeting }));
      if (id === 'pitch') {
        card.dataset.practiceStatus = stepStatus(progress.presentation);
        card.append(element('small', {
          textContent: (arabic ? 'التدريب · ' : 'תרגול · ') + statusText[card.dataset.practiceStatus],
        }));
      }
    }
    const bioMeeting = program==='biomimicry-elementary' ? progress.bioMeeting : null;
    const bioLesson = {research:7, product:8, prompt:8, poster:9, pitch:10}[id];
    const locked = (space && progress.spaceMeeting && station.lesson>progress.spaceMeeting)
      || (bioMeeting && bioLesson>bioMeeting);
    if(locked){
      card.removeAttribute('href');
      card.setAttribute('aria-disabled','true');
      card.querySelector('.hub-step-status').textContent=arabic?'بانتظار فتح اللقاء':'ממתינים לפתיחת המפגש';
    }
    if (space ? !locked && state!=='completed' && !list.querySelector('[data-suggested]') : id === suggested) {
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
  const total = stations.length;
  const meter = element('div', { className: 'hub-progress' });
  meter.setAttribute('role', 'progressbar');
  meter.setAttribute('aria-valuemin', '0');
  meter.setAttribute('aria-valuemax', String(total));
  meter.setAttribute('aria-valuenow', String(counts.completed));
  meter.setAttribute('aria-valuetext', `${counts.completed}/${total}`);
  meter.setAttribute('aria-label', arabic ? 'التقدم في المراحل' : 'התקדמות בשלבים');
  const track = element('span', { className: 'hub-progress-track' });
  for (const state of states) track.append(element('span', { className: 'hub-progress-seg' }));
  [...track.children].forEach((segment, index) => { segment.dataset.status = states[index]; });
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
}

function elementaryProgress(poster) {
  const modules = poster.state.modules ?? {};
  const progress = Object.fromEntries(Object.entries(modules).map(([id, entry]) => [id, entry?.status ?? 'in_progress']));
  progress.presentation = modules.pitch?.state?.presentationProgress?.status;
  progress.poster = poster.submittedAt ? 'completed' : posterHasContent(poster);
  return progress;
}

function renderLogin(main, { language, onSubmit, errorText, compact, entry, allowPastedLink, incomingCode }) {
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
    pattern: allowPastedLink ? '[0-9٠-٩۰-۹]{4,6}' : entry ? '[0-9٠-٩۰-۹]{4}' : '[1-9١-٩۱-۹][0-9٠-٩۰-۹]{5}',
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
      await onSubmit(form.querySelector('#group-code').value.trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15)), linkField.value);
    } finally {
      submit.disabled = false;
    }
  });
  main.append(form);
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
  if (program === 'spacetech') document.title = language === 'ar' ? profile.translations[brand.title] : brand.title;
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
  showHubLoading(main, language);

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
  originalHeader.querySelector('.module-shell-nav')?.remove();
  async function showWorkspace(binding, entering = params.get('enter') === '1') {
    shellRoot.classList.remove('spacetech-group-login');
    showHubLoading(main, language);
    const requestedParam = params.get('open');
    const redirectRequested = requested => {
      if (profile.projectWorkspace?.enabled && requested === 'product' && profile.modules?.product) {
        location.replace(moduleHref(program, 'product', language, true, profile));
        return true;
      }
      if (program === 'spacetech' && groupModules.includes(requested)) {
        location.replace(groupModuleUrl(requested, language).href);
        return true;
      }
      if (program !== 'spacetech' && !(program === 'portzot-derech' && requested !== 'pitch') &&
          (studentModules(profile).includes(requested) || (program === 'biomimicry-elementary' && requested === 'presentation' && profile.modules.pitch)) &&
          !(program === 'biomimicry-elementary' && requested === 'research')) {
        location.replace(moduleHref(program, requested, language, true, profile));
        return true;
      }
      return false;
    };
    // Normal stage transitions do not need the research-group lookup before navigation.
    if (!entering && redirectRequested(requestedParam)) return;
    const request = (action, data) => researchGroupRequest(action, { id: binding.poster.id, ...data }, binding.access);
    const research = binding.poster.sandbox ? null : await researchGroupForPoster(profile, binding.poster.id, binding.access);
    if (research?.linked && !research.members.length) {
      const poster = binding.poster;
      const roster = preparePosterRoster(poster.state, poster.groupMembers ?? poster.participants);
      const names = participantNames(roster.participants);
      if (names.length) research.members = names;
    }
    const elementary = program === 'biomimicry-elementary' && profile.projectWorkspace?.enabled;
    // Linked groups, and elementary entries that asked for a workspace station,
    // open the hub. A poster entry still continues to the poster editor.
    // A signed-in activity request can continue directly.
    const requested = entering && (research?.linked || (elementary && requestedParam !== 'poster')) ? null : requestedParam;
    if (entering) {
      const clean = new URL(location.href);
      for (const key of ['enter', 'open']) {
        params.delete(key);
        clean.searchParams.delete(key);
      }
      history.replaceState(history.state, '', clean);
    }
    if (redirectRequested(requested)) return;
    let editor;
    const flush = () => editor?.flush() ?? Promise.resolve(true);
    if (program === 'spacetech' || program === 'portzot-derech' || profile.studentWorkspace?.sharedGroupCode) {
      originalHeader.hidden = true;
      const resolvedGroupTitle = research?.linked
        ? [(language === 'ar' ? 'المجموعة ' : 'קבוצה ') + research.number, research.name].filter(Boolean).join(' · ')
        : binding.poster?.title || binding.poster?.state?.values?.['poster-project'] || loadGroupSession(program)?.title || '';
      groupHeader = mountGroupHeader({ before: main, active: 'hub', flush, language,program,brandName:profile.brand.title.split('|')[0].trim(),brandNameArabic:profile.translations?.[profile.brand.title]?.split('|')[0].trim(),groupTitle:program === 'biomimicry-elementary' ? resolvedGroupTitle : '',modules:studentModules(profile),projectLinks:(id,lang)=>projectModuleUrl(profile,id,lang) });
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
    const title = group => [(language === 'ar' ? 'المجموعة ' : 'קבוצה ') + group.number, group.name].filter(Boolean).join(' · ');
    const portzot = program === 'portzot-derech' && research?.linked;
    async function progressFor(poster) {
      if (elementary) {
        const progress = await elementaryProgress(poster);
        progress.bioMeeting = research?.bioMeeting;
        return progress;
      }
      const progress = moduleProgressSummary(poster.state.modules);
      for (const [id, entry] of Object.entries(poster.state.modules ?? {})) {
        if (entry?.status) progress[id] = entry.status;
      }
      if (poster.state.modules?.prompt?.state?.outputs?.some(item => item?.body)) progress.prompt = 'completed';
      if (program === 'spacetech') {
        progress.spaceMeeting=research?.spaceMeeting;
        const done=poster.state.modules?.presentation?.state?.practice?.done;
        if(Array.isArray(done))progress.presentation=[0,1,2,3,4,5].every(i=>done.includes(i))?'completed':'in_progress';
        progress.worksheet = worksheetProgress(poster.state.research);
        const { answered } = progress.worksheet;
        progress.research = answered.size > 0 ? 'in_progress' : false;
      }
      if (portzot) {
        const external = await request('portzot_poster_load', {});
        const split = external?.project?.splitFlowState;
        const visited = split?.workspaceStages ?? {};
        progress.research = visited.research || Boolean(split && Object.entries(split.research ?? {})
          .some(([key, value]) => !['studentNames', 'schoolName', 'className'].includes(key) && value));
        progress.prompt ||= visited.prompt || split?.step === 2;
        progress.poster = visited.poster || Boolean(split && split.step === (external.project.productType === 'physical' ? 3 : 4));
      } else progress.poster = poster.submittedAt ? 'completed' : posterHasContent(poster);
      return progress;
    }
    const listeners = new AbortController();
    renderWorkspace(main, {
      program,
      profile,
      language,
      groupTitle: research?.linked ? title(research) : cloud.groupTitle,
      code: cloud.code || loadGroupSession(program)?.code || '',
      progress: await progressFor(binding.poster),
      async onLogout() {
        if (!await flush()) return;
        listeners.abort();
        const active = loadGroupSession(program);
        removeSandboxBanner();
        await endGroupSession(program, active);
        showLogin();
      },
    });
    if (research?.linked) {
      editor = mountResearchGroup(main, {
        profile, group: research, language, inline: true, step: 'roster', initial: {},
        save: data => request('save', data),
        onDone: saved => { main.querySelector('.hub-project').textContent = title(saved); },
      });
      main.querySelector('.hub-meta').after(editor.form);
    }
    const list = main.querySelector('.hub-steps');
    const researchCard = list.querySelector('[data-step="research"]');
    const children = new WeakSet();
    const visit = async event => {
      const link = event.target.closest('a');
      if (!link || !link.hasAttribute('href') || event.defaultPrevented) return;
      event.preventDefault();
      const destination = new URL(link.href);
      if (destination.origin === location.origin) {
        if (await flush()) location.assign(destination.href);
        return;
      }
      const current = loadGroupSession(program);
      if (!current?.session || current.posterId !== binding.poster.id) return;
      try {
        const organism = params.get('organism');
        if (elementary && /^[a-z0-9_-]{1,80}$/i.test(organism ?? '')) destination.searchParams.set('id', organism);
        const open = portzot ? openPortzotActivity : openBiomimicryResearch;
        const child = open(destination.href, current, async () => {
          if (await flush()) return true;
          child.close();
          return false;
        });
        children.add(child);
      } catch {
        alert(language === 'ar' ? 'يرجى السماح بالنوافذ المنبثقة.' : 'יש לאפשר חלונות קופצים בדפדפן.');
      }
    };
    list.addEventListener('click', visit);
    if (portzot) {
      const cardUrl = new URL('https://portzot-derech.org/steps/prd-card.html');
      cardUrl.searchParams.set('lang', language);
      const card = element('a', { className:'shell-btn', href:cardUrl.href,
        textContent: language === 'ar' ? 'بطاقة التوصيف' : 'כרטיס האפיון' });
      card.addEventListener('click', visit);
      main.querySelector('.module-toolbar-row').prepend(card);
    }
    if (elementary || portzot || (program === 'spacetech' && research?.linked)) {
      const origin = portzot ? 'https://portzot-derech.org' : new URL(researchCard.href).origin;
      window.addEventListener('message', event => {
        if (event.origin === origin && children.has(event.source) &&
            event.data?.type === 'group-activity-saved') void refresh();
      }, { signal: listeners.signal });
      // External activities open in a separate tab. Refresh the cards in place
      // so returning to this tab never replaces an unfinished roster edit.
      let refreshing = false;
      async function refresh() {
        if (refreshing || document.hidden || !list.isConnected) return;
        refreshing = true;
        try {
          const active = loadGroupSession(program);
          if (active?.session !== binding.access.session || active.posterId !== binding.poster.id) return;
          const poster = await requestCentralPoster(binding.runtime, 'load', { id: active.posterId }, binding.access);
          if (!list.isConnected || listeners.signal.aborted || poster.id !== active.posterId) return;
          if((program==='spacetech' || program==='biomimicry-elementary') && research?.linked){
            const latest=await researchGroupForPoster(profile,poster.id,binding.access);
            if(!latest?.linked||!list.isConnected)return;
            research.spaceMeeting=latest.spaceMeeting;
            research.bioMeeting=latest.bioMeeting;
          }
          const updated = document.createDocumentFragment();
          renderProgress(updated, { program, profile, language, progress: await progressFor(poster) });
          list.replaceChildren(...updated.querySelector('.hub-steps').childNodes);
          main.querySelector('.hub-progress').replaceWith(updated.querySelector('.hub-progress'));
        } catch {
          status.hidden = false;
          status.textContent = messages.network;
        } finally { refreshing = false; }
      }
      window.addEventListener('focus', refresh, { signal: listeners.signal });
      document.addEventListener('visibilitychange', refresh, { signal: listeners.signal });
      if (elementary && requested === 'research') researchCard.click();
    }
  }

  // The separate Portzot poster editor remains closed to direct central login.
  // Only the existing course-scoped research code service can resume a linked group.
  const researchOnly = program === 'portzot-derech' && entry.publicEntry !== true;
  function showLogin(errorText = '') {
    groupHeader?.remove();
    groupHeader = null;
    originalHeader.hidden = false;
    if (researchOnly || profile.studentWorkspace?.sharedGroupCode) shellRoot.classList.add('spacetech-group-login');
    const fragment = new URLSearchParams(location.hash.slice(1));
    const id = fragment.get('group'), entryKey = fragment.get('key');
    const entry = /^[a-f0-9-]{36}$/i.test(id ?? '')
      && /^[a-f0-9]{64}$/.test(entryKey ?? '') ? {id, entryKey} : null;
    renderLogin(main, {
      entry,
      allowPastedLink: Boolean(profile.projectWorkspace?.enabled),
      language,
      incomingCode,
      compact: researchOnly || Boolean(profile.studentWorkspace?.sharedGroupCode),
      errorText,
      async onSubmit(code, shortLink) {
        try {
          status.hidden = false;
          status.textContent = language === 'ar' ? 'جارٍ الدخول…' : 'מתחברים…';
          if (researchOnly) return await resumeResearchGroup(code, language, program);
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
          await showWorkspace(binding, true);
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
    else if (researchOnly && (await researchGroupRequest('available').catch(() => null))?.available) showLogin();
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
  const message = document.documentElement.lang === 'ar'
    ? 'تعذّر تحميل مساحة المجموعة. حاولوا مجددًا.'
    : 'לא הצלחנו לטעון את מרחב הקבוצה. נסו שוב.';
  const main = shellRoot.querySelector('#module-shell-main');
  if (main) {
    const alert = element('p', { className: 'module-shell-status', role: 'alert', textContent: message });
    const retry = element('button', {
      type: 'button',
      className: 'shell-btn',
      textContent: document.documentElement.lang === 'ar' ? 'إعادة المحاولة' : 'ניסיון נוסף',
    });
    retry.addEventListener('click', () => location.reload());
    main.replaceChildren(alert, retry);
    shellRoot.hidden = false;
    status.hidden = true;
  } else {
    status.hidden = false;
    status.textContent = message;
  }
});
