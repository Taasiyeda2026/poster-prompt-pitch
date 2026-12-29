import { researchGroupRequest } from './research-group.js';
import { allSettledLimited } from './request-savings.js';
import { canPrintProfessional } from './poster-print.js';
import { mountManagementOverview } from './management-overview.js';
import { mountInstructorCodesPanel } from './instructor-codes-panel.js';
import { mountAdminSandboxPanel } from './admin-sandbox-panel.js';
import { mountSharedLogoPanel } from './shared-logo-panel.js';
import { dashboardLogin } from '../../spacetech/poster-dashboard-login.js';
import { newToken, posterRequest, verifyPosterStaff, schoolLogoRequest } from '../../spacetech/poster-cloud.js';
import { openManagement } from './management-handoff.js';
import { mountActivityArchive } from './activity-archive.js?v=3';
import { ACTIVE_ACTIVITY_SEASON, filterActiveSeasonActivities, seasonLabel } from './active-season.js';

export function mountManagementHome({ icons, getLanguage, loadRegistry, getProgramName }) {
  const G = id => document.getElementById(id);
  const shell = document.querySelector('.shell');
  const toggle = G('management-toggle');
  const panel = G('management-panel');
  const student = G('student-panel');
  const status = G('management-status');
  const courses = G('management-courses');
  const overview = G('management-overview');
  const sandboxToggle = G('management-sandbox-toggle');
  const sandboxContainer = G('management-sandbox');
  const codesToggle = G('management-codes-toggle');
  const codesContainer = G('management-codes');
  const archiveToggle = G('activity-archive-toggle');
  const logoToggle = G('management-logo-toggle');
  const logoPanel = G('management-logos');

  const L = (he, ar) => getLanguage() === 'ar' ? ar : he;
  let token = null, data = null, pending = false, refreshing = false, generation = 0;
  let refreshedAt = 0, refreshNeeded = false;
  const children = new Set();

  const languageSwitch = document.querySelector('.language-switch');
  const languageBar = document.querySelector('.language-bar');
  const languageSlot = G('management-language-slot');

  // The management entry belongs to the course picker only; the language switch
  // moves into the management title row while the panel is open.
  function setManagementShell(active) {
    shell?.classList.toggle('is-management', Boolean(active));
    toggle.hidden = Boolean(active);
    if (languageSwitch && languageSlot && languageBar) (active ? languageSlot : languageBar).prepend(languageSwitch);
  }

  function openCourse(program, poster = null) {
    try { children.add(openManagement(program, getLanguage(), token, window, null, poster)); }
    catch { status.textContent = L('יש לאפשר חלונות קופצים ולנסות שוב.', 'يرجى السماح بالنوافذ المنبثقة والمحاولة مجددًا.'); }
  }

  const print = (button, item) => {
    if (button.disabled || !token || data?.professionalPrint !== true) return;
    try {
      const archive = item.activityId ? { ...item, mode: 'pdf-large' } : null;
      const selection = archive ? null : { posterId: item.posterId, mode: 'pdf-large' };
      children.add(openManagement(item.program, getLanguage(), token, window, archive, selection));
    } catch {
      status.textContent = L('לא ניתן לפתוח את חלון ההדפסה. יש לאפשר חלונות קופצים ולנסות שוב.', 'تعذّر فتح نافذة الطباعة. اسمحوا بالنوافذ المنبثقة وحاولوا مجددًا.');
    }
  };

  const printClass = (button, item) => {
    // The overview disables the button before invoking this callback to prevent double clicks.
    if (!token || data?.professionalPrint !== true) return;
    if (!item?.activityId || !item?.posterIds?.length) return;
    try {
      children.add(openManagement(
        item.program,
        getLanguage(),
        token,
        window,
        null,
        null,
        {
          activityId: item.activityId,
          posterIds: item.posterIds,
          program: item.program,
          programName: item.programName,
          school: item.school,
          classGroup: item.classGroup,
        },
      ));
    } catch {
      status.textContent = L('לא ניתן לפתוח את חלון ההפקה הכיתתית. יש לאפשר חלונות קופצים ולנסות שוב.', 'تعذّر فتح نافذة إنتاج الصف. اسمحوا بالنوافذ المنبثقة وحاولوا مجددًا.');
    }
  };

  async function centralConfiguration() {
    const [registry, runtimeResponse] = await Promise.all([
      loadRegistry(), fetch('cloud-runtime.json', { cache: 'no-store' }),
    ]);
    if (!runtimeResponse.ok) throw Error('network');
    const runtime = await runtimeResponse.json();
    const project = new URL(runtime.url);
    if (project.protocol !== 'https:' && !(project.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(project.hostname))) {
      throw Error('denied');
    }
    return { registry, runtime, project };
  }

  async function centralRpc(bearer, endpoint, body, configuration = null) {
    const { runtime, project } = await (configuration ?? centralConfiguration());
    const response = await fetch(new URL('/rest/v1/rpc/' + endpoint, project), {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
      headers: {
        apikey: runtime.publishableKey,
        Authorization: 'Bearer ' + bearer,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw Error([401, 403].includes(response.status) ? 'denied' : 'network');
    const result = await response.json();
    if (result?.error) throw Error(result.error);
    return result;
  }

  async function centralScope(bearer, program, configuration) {
    const config = await configuration;
    const entry = config.registry[program];
    if (!entry?.centralCloudEnabled && !entry?.researchGroupManagement) return null;
    const scoped = await centralRpc(bearer, 'central_poster', { p_action: 'manage', p: { program } }, config);
    if (!Array.isArray(scoped?.activities)) throw Error('denied');
    return { ...scoped, program, activities: filterActiveSeasonActivities(scoped.activities) };
  }

  async function runProgramAction(program, action, params = {}) {
    if (!token || !data) throw Error('denied');
    const entry = data.registry?.[program];
    if (entry?.managementBackend === 'legacy') {
      return posterRequest(action, params, { bearer: token });
    }
    return centralRpc(token, 'central_poster', {
      p_action: action,
      p: { ...params, program },
    });
  }

  async function handleGroupAction(program, action, params = {}) {
    if (['list','create','adopt','portzot_card_load'].includes(action)) {
      return researchGroupRequest(action, params, { program, bearer: token });
    }
    if (action === 'staff_create') {
      return runProgramAction(program, 'staff_create', {
        activityId: params.activityId,
        requestId: crypto.randomUUID(),
        ticket: newToken(),
        session: newToken(),
        participants: [],
      });
    }
    return runProgramAction(program, action, params);
  }

  const renderOverview = mountManagementOverview(overview, {
    icons,
    label: L,
    getLanguage,
    onOpen: openCourse,
    onRefresh: () => refreshManagement(true),
    allowProfessionalPrint: () => data?.professionalPrint === true,
    onPrint: print,
    onClassPrint: printClass,
    getBearer: () => token,
    onPosterAction: (program, action, params) => runProgramAction(program, action, params),
    onGroupAction: handleGroupAction,
    onMessage: message => { status.textContent = message; },
  });

  const archive = mountActivityArchive({
    container: G('management-archive'),
    getBearer: () => token,
    getLanguage,
    canPrint: () => data?.professionalPrint === true,
    onPrint: print,
    onOpen: (context, mode) => {
      try { children.add(openManagement(context.program, getLanguage(), token, window, { ...context, mode })); }
      catch { status.textContent = L('לא ניתן לפתוח את הפוסטר מהארכיון.', 'تعذّر فتح الملصق من الأرشيف.'); }
    },
  });

  const codesPanel = mountInstructorCodesPanel({
    container: codesContainer,
    getLanguage,
    loadCodes: () => centralRpc(token, 'poster_instructor_codes', { p_action: 'list', p: {} }),
    onClose: () => showSubpanel('overview'),
  });

  const sandboxPanel = mountAdminSandboxPanel({
    container: sandboxContainer,
    icons,
    getLanguage,
    getProgramName,
    getRegistry: () => data?.registry,
    callSandbox: (action, params = {}) => centralRpc(token, 'poster_admin_sandbox', { p_action: action, p: params }),
    onChildOpened: child => { if (child) children.add(child); },
    onClose: () => showSubpanel('overview'),
  });

  function showSubpanel(target) {
    const showOverview = target === 'overview';
    const showSandbox = target === 'sandbox';
    const showCodes = target === 'codes';
    const showLogos = target === 'logos';
    const showArchive = target === 'archive';

    if (!showSandbox) sandboxPanel.hide();
    if (!showArchive) archive.hide();
    if (!showCodes) codesPanel.hide();
    if (!showLogos) {
      logoPanel.hidden = true;
      logoPanel.replaceChildren();
    }

    overview.hidden = !showOverview;
    courses.hidden = !showOverview;
    syncToggleButtons();
  }

  function syncToggleButtons() {
    if (sandboxToggle) {
      const open = !sandboxContainer.hidden;
      sandboxToggle.classList.toggle('is-active', open);
      sandboxToggle.setAttribute('aria-pressed', String(open));
      sandboxToggle.textContent = L('סביבת בדיקה', 'بيئة اختبار');
    }
    if (codesToggle) {
      const open = !codesContainer.hidden;
      codesToggle.classList.toggle('is-active', open);
      codesToggle.setAttribute('aria-pressed', String(open));
      codesToggle.textContent = L('קודי מדריכים', 'رموز المرشدين');
    }
    const logosOpen = !logoPanel.hidden;
    logoToggle.classList.toggle('is-active', logosOpen);
    logoToggle.setAttribute('aria-pressed', String(logosOpen));
    logoToggle.textContent = L('לוגואים', 'الشعارات');
    const archiveOpen = !archive.section.hidden;
    archiveToggle.classList.toggle('is-active', archiveOpen);
    archiveToggle.setAttribute('aria-pressed', String(archiveOpen));
    archiveToggle.textContent = L('ארכיון שנמחקו', 'أرشيف المحذوف');
  }

  function translate() {
    toggle.textContent = L('ניהול', 'الإدارة');
    G('management-heading').textContent = data && data.role !== 'instructor'
      ? L('ניהול פוסטרים', 'إدارة الملصقات')
      : L('ניהול הפוסטרים שלי', 'إدارة ملصقاتي');
    G('management-back').textContent = L('חזרה לקורסים', 'العودة إلى البرامج');
    G('management-exit').textContent = L('יציאה', 'خروج');
    syncToggleButtons();
    archive.refreshLabels();
    codesPanel.refreshLabels();
    sandboxPanel.refreshLabels();
    if (data) render();
  }

  function render() {
    courses.replaceChildren();
    const allowed = (data.scopes ?? []).filter(scope => scope.admin === true || scope.activities.length > 0);
    const administrator = allowed.some(scope => scope.admin === true);
    const isInstructor = data.role === 'instructor';
    const canViewCodes = ['admin', 'activities_manager'].includes(data.role);

    G('management-heading').textContent = isInstructor
      ? L('ניהול הפוסטרים שלי', 'إدارة ملصقاتي')
      : L('ניהול פוסטרים', 'إدارة الملصقات');

    const userName = String(data.scopes?.[0]?.name || '').trim();
    const yearText = seasonLabel(ACTIVE_ACTIVITY_SEASON, getLanguage());
    if (allowed.length) {
      status.textContent = [userName, yearText].filter(Boolean).join(' · ');
    } else if (data.logoSchools) {
      status.textContent = [
        userName,
        yearText,
        L('ניהול לוגואים של בתי הספר', 'إدارة شعارات المدارس'),
      ].filter(Boolean).join(' · ');
    } else {
      status.textContent = L(
        'אין פעילויות משויכות בקורסים הזמינים לניהול.',
        'لا توجد أنشطة مرتبطة بك في البرامج المتاحة للإدارة.'
      );
    }
    if (data.unavailable?.length) {
      status.textContent += L(' · חלק מהקורסים אינם זמינים כרגע.', ' · بعض البرامج غير متاحة الآن.');
    }

    if (sandboxToggle) sandboxToggle.hidden = data.role !== 'admin';
    if (codesToggle) codesToggle.hidden = !canViewCodes;
    archiveToggle.hidden = !administrator;
    logoToggle.hidden = !data.logoSchools;

    const anySubpanelOpen = !archive.section.hidden || !logoPanel.hidden || !codesContainer.hidden || !sandboxContainer.hidden;
    courses.hidden = overview.hidden = anySubpanelOpen;
    syncToggleButtons();

    renderOverview(allowed, data.registry, getProgramName, { role: data.role });
  }

  async function loadScopes(bearer) {
    const configuration = await centralConfiguration();
    const researchGroups = await researchGroupRequest('available').then(result => Boolean(result?.available)).catch(() => false);
    const programs = Object.entries(configuration.registry)
      .filter(([, entry]) => entry.centralCloudEnabled === true || entry.managementBackend === 'legacy'
        || (researchGroups && entry.researchGroupManagement));
    // Each program is a separate 'manage' call; keep the burst small.
    const results = await allSettledLimited(programs, 2, async ([program, entry]) => {
      if (entry.managementBackend !== 'legacy') return centralScope(bearer, program, configuration);
      const scoped = await posterRequest('manage', {}, { bearer });
      if (!Array.isArray(scoped?.activities)) throw Error('denied');
      return { ...scoped, program, activities: filterActiveSeasonActivities(scoped.activities) };
    });
    const scopes = results.filter(result => result.status === 'fulfilled' && result.value).map(result => ({ ...result.value, researchGroups }));
    if (!scopes.length) throw Error('network');
    return { scopes, registry: configuration.registry, unavailable: results.filter(result => result.status === 'rejected') };
  }

  async function loadManagement(bearer) {
    const [posters, logos] = await Promise.allSettled([
      verifyPosterStaff(bearer).then(async role => ({
        ...await loadScopes(bearer),
        role,
        professionalPrint: canPrintProfessional(role),
      })),
      schoolLogoRequest('list', {}, { bearer }, true, 'all', 5000),
    ]);
    const logoSchools = logos.status === 'fulfilled' && Array.isArray(logos.value?.schools) ? logos.value.schools : null;
    if (posters.status !== 'fulfilled' && !logoSchools) throw Error('denied');
    return {
      ...(posters.value ?? { scopes: [], unavailable: [], role: 'operation_manager', professionalPrint: false }),
      logoSchools,
    };
  }

  async function refreshManagement(force = true) {
    if (!token || refreshing || pending || panel.hidden || (!force && !refreshNeeded && Date.now() - refreshedAt < 15000)) return;
    refreshing = true;
    refreshNeeded = false;
    const current = token;
    try {
      const fresh = await loadManagement(current);
      if (current !== token) return;
      data = fresh;
      refreshedAt = Date.now();
      render();
      if (!archive.section.hidden) await archive.refresh();
      if (!codesContainer.hidden) await codesPanel.refresh();
      if (!sandboxContainer.hidden) await sandboxPanel.refresh();
    } catch {
      status.textContent = L('לא ניתן לרענן את רשימת הפעילויות כרגע.', 'تعذّر تحديث قائمة الأنشطة حاليًا.');
    } finally {
      refreshing = false;
    }
  }

  function leave(closeChildren = false) {
    generation++;
    token = null;
    data = null;
    courses.replaceChildren();
    renderOverview.reset();
    archive.hide();
    codesPanel.reset();
    sandboxPanel.reset();
    logoPanel.hidden = true;
    logoPanel.replaceChildren();
    courses.hidden = overview.hidden = false;
    status.textContent = '';
    panel.hidden = true;
    student.hidden = false;
    setManagementShell(false);
    toggle.disabled = false;
    pending = false;
    if (closeChildren) {
      for (const child of children) { try { child.close(); } catch {} }
    }
    children.clear();
  }

  toggle.addEventListener('click', async () => {
    if (pending) return;
    if (token && data) {
      student.hidden = true;
      panel.hidden = false;
      setManagementShell(true);
      await refreshManagement();
      return;
    }
    pending = true;
    toggle.disabled = true;
    const current = ++generation;
    try {
      const next = await dashboardLogin();
      const fresh = await loadManagement(next);
      if (current !== generation) return;
      token = next;
      data = fresh;
      refreshedAt = Date.now();
      student.hidden = true;
      panel.hidden = false;
      setManagementShell(true);
      render();
    } catch {
      if (current !== generation) return;
      student.hidden = true;
      panel.hidden = false;
      setManagementShell(true);
      status.textContent = L(
        'לא ניתן להשלים את ההתחברות. יש לנסות שוב או לאפשר חלון קופץ.',
        'تعذّر تسجيل الدخول. حاول مجددًا أو اسمح بالنوافذ المنبثقة.'
      );
    } finally {
      if (current === generation) {
        pending = false;
        toggle.disabled = false;
      }
    }
  });

  sandboxToggle?.addEventListener('click', async () => {
    if (!token || data?.role !== 'admin') return;
    if (!sandboxContainer.hidden) {
      showSubpanel('overview');
      return;
    }
    showSubpanel('sandbox');
    await sandboxPanel.show();
    syncToggleButtons();
  });

  codesToggle?.addEventListener('click', async () => {
    if (!token || !['admin', 'activities_manager'].includes(data?.role)) return;
    if (!codesContainer.hidden) {
      showSubpanel('overview');
      return;
    }
    showSubpanel('codes');
    await codesPanel.show();
    syncToggleButtons();
  });

  logoToggle.addEventListener('click', () => {
    if (!data?.logoSchools || !token) return;
    if (!logoPanel.hidden) {
      showSubpanel('overview');
      return;
    }
    showSubpanel('logos');
    logoPanel.hidden = false;
    syncToggleButtons();
    mountSharedLogoPanel(logoPanel, data.logoSchools, { bearer: token }, getLanguage);
  });

  archiveToggle.addEventListener('click', async () => {
    if (!archive.section.hidden) {
      showSubpanel('overview');
      return;
    }
    showSubpanel('archive');
    await archive.show();
    syncToggleButtons();
  });

  G('management-back').addEventListener('click', () => {
    panel.hidden = true;
    student.hidden = false;
    setManagementShell(false);
  });
  G('management-exit').addEventListener('click', () => leave(true));

  window.addEventListener('message', event => {
    if (event.origin === location.origin && children.has(event.source) && event.data?.type === 'poster-management:changed') {
      refreshNeeded = true;
    }
  });
  window.addEventListener('focus', () => { void refreshManagement(false); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshManagement(false); });
  let idle;
  const touch = () => { clearTimeout(idle); idle = setTimeout(() => leave(), 15 * 60 * 1000); };
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, touch, { passive: true });
  window.addEventListener('pagehide', () => leave());
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', translate));
  translate();
  if (new URLSearchParams(location.search).get('view') === 'management') toggle.focus();
}
