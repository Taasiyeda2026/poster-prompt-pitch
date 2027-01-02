import { prefillResearchPoster, researchGroupForPoster } from './cloud/research-group.js';
import { loadProgramProfile } from './program-profile.js';
import {
  applyCourseUiTheme,
  moduleUrl,
  parseAppRoute,
  projectModuleUrl,
  serviceWorkerScope,
  serviceWorkerUrl,
} from './base-path.js';
import {
  assertContract,
  enabledModules,
  element,
  loadModuleContent,
  MODULE_LABELS,
} from '../modules/contract.js';
import { mountShell } from '../modules/shell.js';
import { bindExistingSession, createModuleCloudApi } from './cloud/module-cloud.js';
import { recheckGroupPageAfterBack, loadGroupSession, loadStaffModuleContext, endGroupSession, deferGroupIdle, isGroupIdle } from './cloud/group-session.js';
import { mountSandboxBanner, openBiomimicryResearch } from './cloud/sandbox-handoff.js';

const MODULE_LOADERS = {
  product: () => import('../modules/biomimicry/product.js'),
  research: () => import('../modules/research/index.js'),
  prompt: () => import('../modules/prompt/index.js'),
  presentation: () => import('../modules/presentation/index.js'),
  pitch: () => import('../modules/pitch/index.js'),
};

const status = document.getElementById('module-status');
const shellRoot = document.getElementById('module-shell');

async function readJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Missing configuration: ' + path);
  return response.json();
}

function parseRoute() {
  const route = parseAppRoute();
  let moduleId = route.moduleId;
  if (!moduleId || moduleId === 'hub') {
    moduleId = new URLSearchParams(location.search).get('module') || '';
  }
  return { program: route.program, moduleId };
}

async function start() {
  const { program, moduleId } = parseRoute();
  if (!program || !moduleId) {
    status.textContent = 'נתיב מודול לא תקין.';
    return;
  }
  if (!MODULE_LOADERS[moduleId]) {
    status.textContent = 'מודול לא נתמך.';
    return;
  }

  const registry = await readJson('programs/registry.json');
  const entry = registry[program];
  if (!entry?.profile) {
    status.textContent = 'אין תצורה לתוכנית.';
    return;
  }
  const profile = await loadProgramProfile(program, entry, readJson);
  await applyCourseUiTheme(profile);
  const language = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'he';
  if (!profile.modules?.[moduleId]) {
    status.textContent = program === 'biomimicry-elementary' && language === 'ar'
      ? 'هذه الوحدة غير مفعّلة في البرنامج.' : 'המודול אינו מופעל בתוכנית.';
    return;
  }

  document.documentElement.lang = language;
  document.documentElement.dir = 'rtl';

  const content = await loadModuleContent(profile, moduleId);
  const isProjectModule = program === 'biomimicry-elementary' && profile.projectWorkspace?.enabled;
  if (isProjectModule || new URLSearchParams(location.search).get('mode') === 'cloud') {
    recheckGroupPageAfterBack(shellRoot);
  }
  if (isProjectModule) {
    document.title = MODULE_LABELS[moduleId]?.[language] ?? document.title;
  }
  if (isProjectModule && ['prompt','pitch'].includes(moduleId) && !content) {
    status.textContent = language === 'ar' ? 'محتوى هذه الوحدة غير متاح.' : 'תוכן המודול אינו זמין.';
    return;
  }
  const staffReview = isProjectModule && new URLSearchParams(location.search).get('staff') === '1';
  if (isProjectModule && moduleId === 'research' && !staffReview) {
    const target = projectModuleUrl(profile, moduleId, language);
    const current = loadGroupSession(program);
    if (!current?.session) {
      location.replace(target.href);
      return;
    }
    const link = element('a', { href: target.href, textContent: language === 'ar' ? 'فتح بحث الطبيعة' : 'פתיחת חקר הטבע' });
    link.addEventListener('click', event => {
      event.preventDefault();
      try {
        openBiomimicryResearch(target.href, current);
      } catch {
        status.textContent = language === 'ar' ? 'يرجى السماح بالنوافذ المنبثقة.' : 'יש לאפשר חלונות קופצים בדפדפן.';
        status.append(' ', link);
      }
    });
    status.replaceChildren(link);
    return;
  }
  const impl = await (staffReview && moduleId === 'research'
    ? import('../modules/biomimicry/research-review.js') : MODULE_LOADERS[moduleId]());
  assertContract(impl, moduleId);
  await impl.validate(content);

  let cloud = null;
  let projectBinding = null;
  let groupTitle = '';
  let studentGroup = false;
  let proposal = {};
  try {
    const staff = loadStaffModuleContext(program);
    if (staff && staff.moduleId && staff.moduleId !== moduleId) {
      // Keep staff context when navigating between modules of the same poster.
    }
    const studentSession = loadGroupSession(program)?.session;
    const binding = await bindExistingSession(program, { allowStaff: isProjectModule ? staffReview : !studentSession });
    if (binding) {
      if (isProjectModule) projectBinding = binding;
      cloud = createModuleCloudApi({
        runtime: binding.runtime,
        access: binding.access,
        poster: binding.poster,
        moduleId,
        readOnly: binding.readOnly,
      });
      if (isProjectModule && ['prompt', 'pitch'].includes(moduleId)) {
        const { bindExistingProjectModule } = await import('../modules/biomimicry/existing-module-cloud.js');
        cloud = bindExistingProjectModule(binding, moduleId, language);
      }
      const research = binding.poster.sandbox ? null : await researchGroupForPoster(profile, binding.poster.id, binding.access);
      const bioLesson = { research: 7, product: 8, prompt: 8, poster: 9, pitch: 10 }[moduleId];
      if (program === 'biomimicry-elementary' && research?.bioMeeting && bioLesson > research.bioMeeting) {
        status.textContent = language === 'ar' ? 'بانتظار فتح اللقاء' : 'ממתינים לפתיחת המפגש';
        return;
      }
      if (research?.linked) {
        proposal = research.proposal ?? {};
        cloud.members = research.members;
        if (program === 'portzot-derech' && moduleId === 'pitch') {
          const { researchGroupRequest } = await import('./cloud/research-group.js');
          const external = await researchGroupRequest('portzot_poster_load', { id: binding.poster.id }, binding.access);
          cloud.researchAnswers = external?.project?.splitFlowState?.research ?? {};
        }
        if (isProjectModule && moduleId === 'pitch') {
          const { preparePosterRoster } = await import('./cloud/poster-identity.js');
          const state = preparePosterRoster(binding.poster.state, research.members);
          projectBinding = { ...binding, poster: { ...binding.poster, state } };
        }
        const readPosterValues = cloud.readPosterValues.bind(cloud);
        cloud.readPosterValues = async () => prefillResearchPoster(profile, {
          values: await readPosterValues(),
        }, research).values;
        cloud.groupTitle = research.name || (language === 'ar' ? 'المجموعة ' : 'קבוצה ') + research.number;
      }
      groupTitle = cloud.groupTitle;
      studentGroup = !binding.fromStaff && Boolean(binding.access.session);
    }
  } catch (error) {
    console.warn('Module cloud session unavailable', error);
  }

  if (program === 'spacetech' && ['pitch', 'presentation'].includes(moduleId) && !cloud &&
      new URLSearchParams(location.search).get('mode') === 'cloud') {
    const { groupGateUrl } = await import('../spacetech/group-header.js');
    location.replace(groupGateUrl(moduleId, language).href);
    return;
  }

  if (staffReview && !projectBinding?.fromStaff) {
    status.textContent = language === 'ar' ? 'افتحوا المجموعة من شاشة الإدارة.' : 'פתחו את הקבוצה דרך ממשק הניהול.';
    return;
  }

  // Cloud entry must never silently fall back to an unscoped local draft.
  if (program !== 'spacetech' && !cloud && (isProjectModule || new URLSearchParams(location.search).get('mode') === 'cloud')) {
    const url = new URL(moduleUrl(program, 'hub'), location.origin);
    url.search = new URLSearchParams({ mode: 'cloud', open: moduleId, lang: language });
    location.replace(url.href);
    return;
  }

  status.hidden = true;
  shellRoot.hidden = false;

  const main = mountShell(shellRoot, {
    program,
    profile,
    language,
    moduleId,
    registryEntry: entry,
    groupTitle,
  });

  const ctx = {
    program,
    profile,
    language,
    content,
    cloud,
    projectBinding,
    proposal,
    drafts: null,
    navigate(id) {
      const enabled = enabledModules(profile);
      if (!enabled.includes(id)) return;
      const url = projectModuleUrl(profile, id, language) ?? new URL(moduleUrl(program, id), location.origin);
      if (language === 'ar') url.searchParams.set('lang', 'ar');
      if (cloud) url.searchParams.set('mode', 'cloud');
      location.href = url.href;
    },
  };

  if (staffReview) {
    const back = document.createElement('a');
    back.className = 'shell-btn';
    back.textContent = language === 'ar' ? 'العودة إلى إدارة المجموعات' : 'חזרה לניהול הקבוצות';
    const url = new URL(moduleUrl(program, 'poster'), location.origin);
    url.search = new URLSearchParams({ mode: 'cloud', view: 'management', lang: language });
    back.href = url.href;
    main.before(back);
  }
  const groupAtMount = studentGroup ? loadGroupSession(program) : null;
  if (groupAtMount?.sandbox || projectBinding?.poster?.sandbox) {
    mountSandboxBanner(language);
  }
  const practice = isProjectModule && studentGroup && moduleId === 'pitch' &&
    new URLSearchParams(location.search).get('activity') === 'presentation';
  let mounted;
  try {
    if (practice) {
      document.title = MODULE_LABELS.presentation[language];
      const frame = element('iframe', {
        title: document.title,
        src: new URL(language === 'ar' ? 'presentation-ar.html' : 'presentation.html', location.href).href,
      });
      frame.style.cssText = 'width:100%;height:80dvh;border:0';
      // The embedded activity has its own standalone home links. In the
      // workspace those would open a second editor inside the frame.
      frame.addEventListener('load', () => frame.contentDocument?.querySelector('.site-nav')?.remove());
      const { trackPresentation } = await import('../modules/biomimicry/presentation-progress.js');
      mounted = await trackPresentation(frame, projectBinding, language);
      main.append(frame);
    } else mounted = await impl.mount(main, ctx);
  } catch (error) {
    if (!isProjectModule || error.message !== 'denied') throw error;
    const hub = new URL(moduleUrl(program, 'hub'), location.origin);
    hub.search = new URLSearchParams({ mode: 'cloud', lang: language });
    main.replaceChildren(
      element('h1', { textContent: language === 'ar' ? 'هذه المرحلة غير متاحة' : 'השלב הזה אינו זמין' }),
      element('p', { role: 'status', textContent: language === 'ar'
        ? 'عودوا إلى مساحة العمل واختاروا مرحلة متاحة للمجموعة.'
        : 'חזרו למרחב העבודה ובחרו שלב שפתוח לקבוצה.' }),
      element('a', { className: 'shell-btn', href: hub.href, textContent: language === 'ar'
        ? 'العودة إلى مساحة العمل' : 'חזרה למרחב העבודה' }),
    );
    return;
  }
  if (studentGroup && mounted?.flush && !isProjectModule &&
      ['research', 'presentation', 'pitch'].includes(moduleId)) {
    // Save worksheet edits even if the next action is a browser reload.
    const persist = mounted.flush;
    let timer;
    let dirty = false;
    let generation = 0;
    mounted.flush = async () => {
      clearTimeout(timer);
      const version = generation;
      try {
        if (await persist() === false || generation !== version) return false;
        dirty = false;
        status.hidden = true;
        return true;
      } catch {
        status.hidden = false;
        status.textContent = language === 'ar' ? 'تعذّر الحفظ. تحقّقوا من النسخة المحفوظة.' : 'השמירה נכשלה. בדקו את הגרסה השמורה.';
        return false;
      }
    };
    main.addEventListener('input', () => {
      generation++;
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(mounted.flush, 650);
    });
    window.addEventListener('beforeunload', event => {
      if (dirty) event.preventDefault();
    });
  }
  if (studentGroup && mounted?.flush) {
    let closing = false;
    window.addEventListener('poster:session-idle', event => {
      event.preventDefault();
      if (closing) return;
      closing = true;
      void (async () => {
        try {
          const saved = await mounted.flush();
          if (!isGroupIdle(program)) return;
          if (saved === false) {
            deferGroupIdle(program);
            return;
          }
          document.body.hidden = true;
          await endGroupSession(program, groupAtMount);
          location.reload();
        } catch {
          if (isGroupIdle(program)) deferGroupIdle(program);
        } finally { closing = false; }
      })();
    });
  }
  if (studentGroup && (profile.studentWorkspace?.sharedGroupCode || program === 'portzot-derech' || program === 'biomimicry-elementary')) {
    const { mountGroupHeader, groupModuleUrl } = await import('../spacetech/group-header.js');
    if (program === 'biomimicry-elementary' && moduleId === 'pitch') {
      const switcher = document.createElement('a');
      switcher.className = 'shell-btn';
      switcher.href = groupModuleUrl(practice ? 'pitch' : 'presentation', language, program).href;
      switcher.textContent = practice ? (language === 'ar' ? 'العودة إلى الخطاب' : 'חזרה לפיץ׳')
        : (language === 'ar' ? 'التدرّب على التقديم' : 'תרגול קתימב״ה');
      switcher.onclick = async event => {
        event.preventDefault();
        if (await mounted?.flush?.() !== false) location.assign(switcher.href);
      };
      main.before(switcher);
    }
    shellRoot.querySelector('.module-shell-header')?.remove();
    const renderedProjectTitle = main.querySelector('#poster-project')?.value?.trim() || '';
    const resolvedGroupTitle = groupTitle || projectBinding?.poster?.title ||
      projectBinding?.poster?.state?.values?.['poster-project'] || renderedProjectTitle ||
      loadGroupSession(program)?.title || '';
    mountGroupHeader({ before: main, active: practice ? 'presentation' : moduleId, language, flush: mounted?.flush,program,brandName:profile.brand.title.split('|')[0].trim(),brandNameArabic:profile.translations?.[profile.brand.title]?.split('|')[0].trim(),groupTitle:program === 'biomimicry-elementary' ? resolvedGroupTitle : '',modules:enabledModules(profile),projectLinks:(id,lang)=>projectModuleUrl(profile,id,lang) });
  }
  document.documentElement.dataset.ready = 'true';

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register(serviceWorkerUrl(), { scope: serviceWorkerScope() })
      .catch(error => console.warn('Static cache unavailable', error));
  }
}

start().catch(error => {
  console.error(error);
  status.hidden = false;
  shellRoot.hidden = true;
  status.textContent = document.documentElement.lang === 'ar'
    ? 'تعذّر تحميل الوحدة. حاولوا مجددًا.' : 'לא הצלחנו לטעון את המודול. נסו שוב.';
});
