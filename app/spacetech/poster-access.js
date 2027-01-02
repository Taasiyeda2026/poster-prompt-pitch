import { showResearchReference } from './research-reference.js';
import { recordProposalImports, watchResearchSuggestions } from '../core/research-transfer.js';
import { prefillSpacePoster } from './research-poster.js';
import { prefillResearchPoster, researchGroupForPoster } from '../core/cloud/research-group.js';
import { recheckGroupPageAfterBack } from '../core/cloud/group-session.js';
import { participantNames, posterIdentityDefaults, posterLanguage, preparePosterRoster } from '../core/cloud/poster-identity.js';
import { mountPosterDetails } from '../core/cloud/management-details.js';
import {professionalPdfLabel} from '../core/cloud/direct-poster-pdf.js';
import {
  classProfessionalPdfErrorMessage,
  runClassProfessionalPrint,
  showClassProfessionalProgress,
} from '../core/cloud/class-professional-pdf.js';
import { canPrintProfessional, printManagedPoster } from '../core/cloud/poster-print.js';
import {groupEntryControls} from '../core/cloud/group-entry-controls.js';
import { createToolbarKit } from '../core/cloud/toolbar-kit.js';
import { schoolLogoSearch } from '../core/cloud/school-logo-search.js';
import { matchesPosterStatus, posterActions } from '../core/cloud/poster-management-state.js';
import { receiveManagement, readManagementSelection, notifyManagementChanged } from '../core/cloud/management-handoff.js';
import { prepareArchivedPoster } from '../core/cloud/activity-archive.js?v=2';
import { groupGateUrl, mountGroupHeader } from './group-header.js';
import { clearGroupSession, loadGroupSession, saveGroupSession, endGroupSession, deferGroupIdle, isGroupIdle } from '../core/cloud/group-session.js';
import { mountSandboxBanner, removeSandboxBanner } from '../core/cloud/sandbox-handoff.js';
import { arabic, setArabic, translate as t, schoolNameArabic, classNameArabic, translateInterfaceText } from './poster-language.js?v=research-workspace-1';
import { createPosterMedia, decodePosterState, encodePosterState, newToken, posterRequest, verifyPosterStaff, schoolLogoRequest, schoolLogoMedia, sharedPosterLogo, recoveryKey, endPosterSession } from './poster-cloud.js?v=20261208-runtime-v1';

import { dashboardLogin } from './poster-dashboard-login.js?v=20261128-taasi-v1';

const root = document.getElementById('poster-access-content');
const status = document.getElementById('poster-access-status');
const homeTitle = 'SpaceTech | מרחב חקר';
const title = document.getElementById('poster-access-title');
const editor = window.posterEditor;
recheckGroupPageAfterBack(document.body);
const drafts = window.posterDrafts;
const temporaryDrafts = new WeakMap();
const toolbar = document.createElement('div');
toolbar.className = 'poster-cloud-toolbar';
document.querySelector('#toolbar .poster-nav').append(toolbar);

const messages = {
  code: 'הקוד לא נמצא או שאינו זמין. בדקו אותו ונסו שוב.',
  no_activities: 'קוד המדריך תקין, אך אין פעילויות משויכות אליך בקורס זה לשנת תשפ״ז.',
  denied: 'אין גישה לפוסטר. נסו להיכנס מחדש.',
  rate_limit: 'בוצעו ניסיונות רבים. המתינו ונסו שוב.',
  login: 'ההתחברות לא הושלמה. יש להתחבר דרך הדשבורד ולנסות שוב.',
  network: 'לא ניתן להתחבר כרגע. בדקו את החיבור ונסו שוב.',
  image: 'בחרו תמונת PNG, JPEG, WebP, GIF או AVIF בגודל של עד 8 MB.',
  invalid: 'בדקו את הפרטים ונסו שוב.',
  invalid_entry_code: 'קוד הכניסה החדש חייב להכיל 4–6 ספרות בלבד.',
  capacity: 'אין אפשרות להקצות קוד כרגע.',
  popup_blocked: 'חלון ההתחברות נחסם. יש לאפשר חלונות קופצים ולנסות שוב.',
  popup_closed: 'חלון ההתחברות נסגר לפני השלמת האימות. אפשר לנסות שוב.',
  popup_timeout: 'זמן ההתחברות הסתיים. אפשר לנסות שוב.',
};

let staff = null;
let groupHeader;
let idleGroup;
let idleClosing = false;
window.addEventListener('poster:session-idle', event => {
  if (!idleGroup) return;
  event.preventDefault();
  if (idleClosing) return;
  idleClosing = true;
  const subject = idleGroup;
  void (async () => {
    try {
      await editor.flush();
      await waitForPosterSave();
      if (idleGroup !== subject || !isGroupIdle('spacetech')) return;
      if (editor.hasUnsavedChanges() || pendingSaves) {
        deferGroupIdle('spacetech');
        return;
      }
      document.body.hidden = true;
      await endGroupSession('spacetech', subject, endPosterSession);
      location.reload();
    } catch {
      if (idleGroup === subject && isGroupIdle('spacetech')) deferGroupIdle('spacetech');
    } finally { idleClosing = false; }
  })();
});
let researchObserver;
let waitForPosterSave = () => Promise.resolve();
let pendingSaves = 0;
window.addEventListener('beforeunload', event => {
  if (document.body.hidden || (!editor.hasUnsavedChanges() && pendingSaves === 0)) return;
  event.preventDefault();
  event.returnValue = '';
});
window.addEventListener('poster:dirty',()=>{const el=toolbar.querySelector('[role=status]');if(el&&el.dataset.conflicted!=='true'){el.dataset.statusKey='שומר...';el.dataset.tone='saving';el.textContent=t('שומר...');}});
const editorHome = document.getElementById('poster-editor-home');
let managementLanguageRefresh = null;
let accessChoicesRefresh = null;
let leavingForHome = false;
editorHome.addEventListener('click', async (event) => {
  event.preventDefault();
  if(!accessRoot.hidden){window.location.assign(editorHome.href);return;}
  if (leavingForHome) return;
  leavingForHome = true;
  editorHome.setAttribute('aria-busy', 'true');
  try {
    await editor.flush();
    await waitForPosterSave();
    if (editor.hasUnsavedChanges() &&
        !confirm(t('יש שינויים שטרם נשמרו בענן. לחזור בכל זאת?'))) return;
    window.location.assign(editorHome.href);
  } catch (error) {
    alert(t(messages[error.message] ?? messages.network));
  } finally {
    leavingForHome = false;
    editorHome.removeAttribute('aria-busy');
  }
});

const language = document.getElementById('poster-editor-language');
const accessRoot = document.getElementById('poster-access');

function languageDestination() {
  const url = new URL(location.href);
  if (arabic && groupHeader) url.searchParams.set('lang', 'he');
  else if (arabic) url.searchParams.delete('lang');
  else url.searchParams.set('lang', 'ar');
  return url;
}
function syncLanguageControls() {
  language.textContent = arabic ? 'עברית' : 'العربية';
  language.lang = arabic ? 'he' : 'ar';

  for(const toggle of document.querySelectorAll('#poster-editor-language')){
    toggle.textContent=language.textContent;toggle.lang=language.lang;
    toggle.setAttribute('aria-label',arabic?'מעבר לעברית':'التبديل إلى العربية');
  }
  document.documentElement.lang = accessRoot.lang = toolbar.lang = arabic ? 'ar' : 'he';
  const homeLabel = arabic ? 'العودة إلى الصفحة الرئيسية' : 'חזרה לדף הבית';
  for (const link of [editorHome]) {
    link.title = homeLabel;
    link.setAttribute('aria-label', homeLabel);
  }
}
syncLanguageControls();
function setPosterLanguage(value) {
  const destination=new URL(location.href);
  if(value) destination.searchParams.set('lang','ar');
  else if(destination.searchParams.get('lang')!=='he') destination.searchParams.delete('lang');
  history.replaceState(history.state,'',destination.href);
  setArabic(value);
  syncLanguageControls();
  window.dispatchEvent(new Event('poster:language-changed'));
}
function switchEditorLanguage() {
  if(language.disabled)return;
  const destination=languageDestination();
  history.replaceState(history.state,'',destination.href);
  setArabic(!arabic);
  syncLanguageControls();
  for(const control of toolbar.querySelectorAll('[data-translation-key]'))setControlLabel(control);
  for(const control of toolbar.querySelectorAll('[data-poster-code]'))control.textContent=t('קוד הקבוצה')+': '+control.dataset.posterCode;
  for(const control of toolbar.querySelectorAll('[data-status-key]'))control.textContent=t(control.dataset.statusKey);
  window.dispatchEvent(new Event('poster:language-changed'));
  if(!accessRoot.hidden){
    const walker=document.createTreeWalker(accessRoot,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode;
      if(node.parentElement.closest('article,summary,option,input,textarea'))continue;
      node.nodeValue=translateInterfaceText(node.nodeValue);
    }
    for(const el of accessRoot.querySelectorAll('[aria-label],[alt],[title]'))for(const attr of ['aria-label','alt','title']){
      if(el.hasAttribute(attr))el.setAttribute(attr,translateInterfaceText(el.getAttribute(attr)));
    }
    accessChoicesRefresh?.();managementLanguageRefresh?.();
  } else {editor.markChanged();}
}
for(const toggle of document.querySelectorAll('#poster-editor-language'))toggle.addEventListener('click',switchEditorLanguage);


function element(tag, text, parent = root) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

const toolbarKit = createToolbarKit(t);
const setControlLabel = toolbarKit.setControlLabel;
const iconButton = (text, icon, action, parent = root) => toolbarKit.iconButton(text, icon, action, parent);

function button(text, action, parent = root, primary = false) {
  const control = element('button', t(text), parent);
  control.type = 'button';
  control.dataset.translationKey = text;
  if (primary) control.dataset.primary = '';
  control.addEventListener('click', action);
  return control;
}

function screen(heading, back) {
  PosterWorkspace.cancel();
  language.disabled=false;
  managementLanguageRefresh = null;accessChoicesRefresh=null;
  document.body.classList.add('poster-access-mode');
  document.getElementById('toolbar').hidden=false;toolbar.replaceChildren();
  document.getElementById('poster-access').classList.remove('is-home');
  root.replaceChildren();
  status.textContent = '';
  title.textContent = t(heading);
  title.focus();
  if (back) button('חזרה', back).dataset.back = '';
}

function field(form, label, properties) {
  const wrapper = element('label', t(label), form);
  const input = element('input', '', wrapper);
  Object.assign(input, properties);
  return input;
}

function showError(error) {
  status.textContent = t(messages[error.message] ?? messages.network);
}

function submit(form, label, action) {
  const submitButton = element('button', t(label), form);
  submitButton.type = 'submit';
  submitButton.dataset.primary = '';
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitButton.disabled) return;
    const back = root.querySelector('[data-back]');
    if (back) back.disabled = true;
    submitButton.disabled = true;
    status.textContent = arabic ? 'جارٍ التحقق…' : 'בודק את הפרטים…';
    try {
      await action();
      if (form.isConnected) status.textContent = '';
    } catch (error) {
      showError(error);
    } finally {
      submitButton.disabled = false;
      if (back) back.disabled = false;
    }
  });
}

function home() {
  staff = null;
  screen(homeTitle);
  document.getElementById('poster-access').classList.add('is-home');
  const actions = element('nav', '', root);
  actions.className = 'poster-home-actions';
  actions.setAttribute('aria-label', t(homeTitle));
  button('המשך תהליך החקר', () => {
    const url = new URL('hub/', location.href);
    url.searchParams.set('mode', 'cloud');
    url.searchParams.set('lang', arabic ? 'ar' : 'he');
    location.assign(url.href);
  }, actions, true);
  // Standalone poster entry remains available to existing poster-only groups.
  button('המשך עבודה על פוסטר', resumeEntry, actions);
  button('יצירת פוסטר חדש', createEntry, actions);
  button('כניסת מדריכים', instructorEntry, actions);
}

function codeForm(heading, caption, pattern, length, action) {
  screen(heading, new URLSearchParams(location.search).get('view') === 'create' ? () => location.assign(groupGateUrl('poster', arabic ? 'ar' : 'he').href) : home);
  const form = element('form');
  const code = field(form, caption, { required: true, pattern, maxLength: length, inputMode: 'numeric', dir: 'ltr' });
  submit(form, 'המשך', () => action(code.value));
  code.focus();
}

function createEntry() {
  codeForm('יצירת פוסטר חדש', 'קוד מדריך', '[0-9]{4}', 4, async (code) => {
    const ticket = newToken();
    const result = await posterRequest('activities', { code, ticket });
    createDetails(ticket, result.activities);
  });
}

function activityLabel(activity) {
  return [arabic?schoolNameArabic(activity.schoolId,activity.school):activity.school, arabic?classNameArabic(activity.grade??''):activity.grade, arabic?classNameArabic(activity.classGroup??''):activity.classGroup].filter(Boolean).join(' · ') || activity.id;
}

function createDetails(ticket, activities) {
  screen('יצירת פוסטר חדש', createEntry);
  const form = element('form');
  const label = element('label', t('בית הספר והכיתה'), form);
  const activity = element('select', '', label);
  activity.required = true;
  if (activities.length > 1) element('option', t('בחרו פעילות'), activity).value = '';
  for (const item of activities) element('option', activityLabel(item), activity).value = item.id;
  accessChoicesRefresh=()=>{for(const option of activity.options){const item=activities.find(item=>item.id===option.value);option.textContent=item?activityLabel(item):t('בחרו פעילות')}};
  const access = { session: newToken() };
  const participantsLabel = element('label', t('שמות חברי הקבוצה, מופרדים בפסיקים'), form);
  const participantsInput = element('input', '', participantsLabel);
  participantsInput.type = 'text';
  participantsInput.dir = 'auto';
  participantsInput.maxLength = 660;
  const requestId = crypto.randomUUID();
  let created;
  submit(form, 'יצירת פוסטר', () => PosterWorkspace.load(async ownsLoad => {
    const participants = participantNames(participantsInput.value);
    if (participants.length > 8 || participants.some(name => [...name].length > 80)) throw new Error('invalid');
    created ??= await posterRequest('create', { requestId, ticket, activityId: activity.value, participants }, access);
    if (!ownsLoad()) return;
    await openGroupPoster(created, access, false, ownsLoad);
    if (!ownsLoad()) return;
    document.querySelector('[data-tab="students"]').click();
    document.querySelector('#pcf input')?.focus();
  }));
}

async function openGroupPoster(poster, access, research, ownsLoad) {
  if (!ownsLoad) return PosterWorkspace.load(current => openGroupPoster(poster, access, research, current));
  if (!ownsLoad()) return;
  groupHeader?.remove();
  researchObserver?.disconnect();
  await openPoster(poster, access, () => {
    groupHeader?.remove();
    researchObserver?.disconnect();
    groupHeader = null;
    idleGroup = undefined;
    void endGroupSession('spacetech', {posterId:poster.id, session:access.session}, endPosterSession);
    home();
  }, false, false, ownsLoad);
  if (!ownsLoad()) return;
  idleGroup = {posterId:poster.id, session:access.session};
  saveGroupSession({ program: 'spacetech', posterId: poster.id, session: access.session,
    code: poster.code, sandbox: Boolean(poster.sandbox), title: poster.state?.values?.['poster-project'], revision: poster.revision });
  const workspace = new URL('hub/?mode=cloud', location.href);
  if (arabic) workspace.searchParams.set('lang', 'ar');
  editorHome.href = workspace.href;
  showResearchReference(document.getElementById('fill-list'), poster.state?.research, arabic ? 'ar' : 'he');
  if (research || window.researchWorksheet?.posterLocked) window.researchWorksheet?.show();
  if (new URLSearchParams(location.search).get('mode') !== 'cloud') return;
  const activeModule = () => document.body.classList.contains('research-active') ? 'research' : 'poster';
  groupHeader = mountGroupHeader({
    before: document.getElementById('toolbar'),
    active: activeModule(),
    language: arabic ? 'ar' : 'he',
    flush: async () => {
      if (activeModule() === 'research') window.researchWorksheet?.transferAnswers();
      await editor.flush();
      await waitForPosterSave();
      return !editor.hasUnsavedChanges();
    },
    switchLanguage: switchEditorLanguage,
  });
  const syncHeader = () => groupHeader?.update(activeModule(), arabic ? 'ar' : 'he');
  researchObserver = new MutationObserver(records => {
    if (records.some(record => (record.oldValue ?? '').split(' ').includes('research-active') !==
        document.body.classList.contains('research-active'))) syncHeader();
  });
  researchObserver.observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
}

window.addEventListener('poster:language-changed', () => {
  groupHeader?.update(document.body.classList.contains('research-active') ? 'research' : 'poster', arabic ? 'ar' : 'he');
  if (document.getElementById('poster-sandbox-banner')) mountSandboxBanner(arabic ? 'ar' : 'he');
});
document.addEventListener('click', event => {
  const link = event.target.closest('#poster-visualization');
  if (!link || !groupHeader || event.defaultPrevented) return;
  event.preventDefault();
  const url = new URL(link.href);
  url.searchParams.set('mode', 'cloud');
  url.searchParams.set('lang', arabic ? 'ar' : 'he');
  groupHeader.navigate(url.href);
});

function resumeEntry(research = false) {
  codeForm('המשך עבודה על פוסטר', 'קוד הקבוצה', '[1-9][0-9]{5}', 6, (code) => PosterWorkspace.load(async ownsLoad => {
    const access = { session: newToken() };
    const poster = await posterRequest('resume', { code }, access);
    if (!ownsLoad()) return;
    await openGroupPoster(poster, access, research === true, ownsLoad);
  }));
}

async function openArchivedPosterFromUrl(token) {
  const params = new URLSearchParams(location.search);
  const fields = ['archiveActivity', 'archivePoster', 'archiveSource', 'archiveProgram', 'archiveMode'];
  if (!fields.some(key => params.has(key))) return false;
  const context = {
    activityId: params.get('archiveActivity'),
    posterId: params.get('archivePoster'),
    sourceSystem: params.get('archiveSource'),
    program: params.get('archiveProgram'),
    mode: params.get('archiveMode'),
  };
  if (!/^[a-z0-9._:-]{1,128}$/i.test(context.activityId || '') ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(context.posterId || '') ||
      !['spacetech', 'central'].includes(context.sourceSystem) ||
      context.program !== 'spacetech' || !['view', 'pdf', 'pdf-large'].includes(context.mode)) {
    throw new Error('invalid');
  }
  if (context.mode === 'pdf-large' && !canPrintProfessional(staff?.role)) throw new Error('denied');
  const result = await prepareArchivedPoster(context, token);
  if (!result.poster?.archived) throw new Error('denied');
  setPosterLanguage(posterLanguage(result.draft, params.get('lang') === 'ar' ? 'ar' : 'he') === 'ar');
  language.disabled = true;
  window.posterSubmit = null;
  window.posterOpenPrompt = null;
  window.refreshSchoolLogo = async () => editor.schoolLogo(result.schoolLogo);
  toolbar.replaceChildren();
  element('strong', arabic ? 'نسخة الأرشيف · للعرض فقط' : 'עותק בארכיון · תצוגה בלבד', toolbar);
  button(arabic ? 'العودة إلى الأرشيف' : 'חזרה לארכיון', () => {
    try { if (window.opener && !window.opener.closed) { window.opener.focus(); window.close(); return; } } catch {}
    location.assign(groupGateUrl('poster', arabic ? 'ar' : 'he').href);
  }, toolbar);
  managementPdfButton(toolbar, () => printPosterFromManagement('pdf', result.poster).catch(showError), context);
  await editor.open({ id: result.poster.id, draft: preparePosterRoster(result.draft), defaults: posterIdentityDefaults(result.poster, result.activity), readOnly: true });
  await editor.schoolLogo(result.schoolLogo);
  await printPosterFromManagement(context.mode, result.poster);
  return true;
}

async function instructorEntry() {
  staff = null;
  screen('כניסת מדריכים', home);
  if (new URLSearchParams(location.search).has('handoff')) {
    try {
      const handoff = await receiveManagement();
      if (handoff?.token) {
        const role = await verifyPosterStaff(handoff.token);
        staff = { bearer: handoff.token, role };
        if (await openArchivedPosterFromUrl(handoff.token)) return;
        if (handoff.classPrint) { await openClassPrintFromManagement(handoff.classPrint); return; }
        const selection = readManagementSelection();
        if (selection) { await openFromManagement(selection.posterId, selection.mode); return; }
        await manage();
        return;
      }
    } catch(error) { staff = null; showError(error); }
  }
  const form = element('form');
  element('p', t('התחברות באמצעות חשבון דשבורד תעשיידע.'), form);
  submit(form, 'התחברות דרך הדשבורד', async () => {
    try {
      const token = await dashboardLogin();
      const role = await verifyPosterStaff(token);
      staff = { bearer: token, role };
      if (await openArchivedPosterFromUrl(token)) return;
      const selection = readManagementSelection();
      if (selection) { await openFromManagement(selection.posterId, selection.mode); return; }
      await manage();
    } catch (error) {
      staff = null;
      throw error;
    }
  });
}

function copyCode(code) {
  return navigator.clipboard.writeText(code).then(() => { status.textContent = t('הקוד הועתק'); }).catch(showError);
}

const printLabel = (he, ar) => arabic ? ar : he;
function printPosterFromManagement(mode, poster) {
  return printManagedPoster(mode, {
    program: t('טכנולוגיות החלל'),
    school: document.getElementById('poster-school')?.value || posterIdentityDefaults(poster)['poster-school'][arabic ? 'ar' : 'he'],
    label: printLabel,
  });
}

function managementPdfButton(parent, action, item) {
  button('PDF', action, parent);
  if (canPrintProfessional(staff?.role)) {
    button(professionalPdfLabel(printLabel), () => openFromManagement(item.posterId, 'pdf-large').catch(showError), parent);
  }
}

async function openFromManagement(id, mode, previous = null) {
  const loaded = await PosterWorkspace.load(async ownsLoad => {
    const access = staff;
    if (mode === 'pdf-large' && !canPrintProfessional(await verifyPosterStaff(access?.bearer))) throw new Error('denied');
    if (!ownsLoad()) return;
    const managementArabic = arabic;
    const poster = await posterRequest('load', { id }, access);
    if (!ownsLoad()) return;
    const back = async () => { setPosterLanguage(managementArabic); await manage(previous); };
    await openPoster(poster, access, back, mode !== 'edit', false, ownsLoad);
    if (!ownsLoad()) return;
    return { poster, ownsLoad };
  });
  if (loaded?.ownsLoad()) await printPosterFromManagement(mode, loaded.poster);
}

async function openClassPrintFromManagement(job) {
  if (!canPrintProfessional(await verifyPosterStaff(staff?.bearer))) throw new Error('denied');
  const managementArabic = arabic;
  const progress = showClassProfessionalProgress(printLabel, document.body);
  toolbar.replaceChildren();
  element('strong', printLabel('הפקת PDF כיתתי', 'إنتاج PDF للصف'), toolbar);
  try {
    await runClassProfessionalPrint({
      posterIds: job.posterIds,
      activityId: job.activityId,
      program: job.programName || t('טכנולוגיות החלל'),
      school: job.school,
      classGroup: job.classGroup,
      label: printLabel,
      loadPoster: id => posterRequest('load', { id }, staff),
      openPoster: poster => openPoster(poster, staff, async () => {}, true, true),
      producePdf: callback => window.producePdf(callback),
      onProgress: (current, total) => progress.update(current, total),
    });
  } catch (error) {
    progress.clear();
    alert(classProfessionalPdfErrorMessage(error, printLabel));
    setPosterLanguage(managementArabic);
    await manage();
    return;
  }
  progress.clear();
  setPosterLanguage(managementArabic);
  try { if (window.opener && !window.opener.closed) { window.opener.focus(); window.close(); return; } } catch {}
  await manage();
}

async function manage(previous = null) {
  const data = await posterRequest('manage', {}, staff);
  try {data.logoSchools=(await schoolLogoRequest('list',{},staff)).schools;} catch(error) {if(error.message!=='denied')throw error;data.logoSchools=[];}
  renderManagement(data, previous);
}

function renderManagement(data, previous = null) {
  screen('ניהול הפוסטרים שלי', home);
  const backToCourses = button(arabic?'العودة إلى البرامج':'חזרה לקורסים',()=>{staff=null;try{if(window.opener&&!window.opener.closed){window.opener.focus();window.close();return;}}catch{}location.assign('../?lang='+(arabic?'ar':'he'));});
  button(arabic?'خروج':'יציאה',()=>{staff=null;location.assign('../?lang='+(arabic?'ar':'he'));});
  const navigation = element('div', '', root);
  navigation.className = 'pm-button-row';
  navigation.append(root.querySelector('[data-back]'));
  element('p', data.name);
  const L=(he,ar)=>arabic?ar:he;
  const entry = groupEntryControls({
    element, button, request: (action, params) => posterRequest(action, params, staff),
    language: () => arabic ? 'ar' : 'he',
    onCreated: activityId => {
      notifyManagementChanged();
      return manage({expanded:new Set([activityId])});
    }, onError:showError, newToken,
    hubUrl:new URL('./hub/', location.href).pathname,
  });
  if(data.logoSchools?.length){const settings=element('details','');settings.className='pm-settings';element('summary',L('לוגואים','الشعارات'),settings);renderSchoolLogos(data.logoSchools,settings);}
  if (data.code) {
    element('p', t('קוד מדריך') + ': ' + data.code);
    button('העתקת קוד מדריך', () => copyCode(data.code), navigation);
  }
  const panel=element('section','');panel.className='pm-panel';
  const stats=element('div','',panel);stats.className='pm-stats';
  const search = field(panel, 'חיפוש לפי שם המוצר, משתתפים או קוד', { type: 'search' });
  const filters=element('div','',panel);filters.className='pm-filters';
  const school=element('select','',filters), group=element('select','',filters), state=element('select','',filters), sort=element('select','',filters);
  const options=(select,items)=>{const old=select.value;select.replaceChildren();for(const [value,label] of items)element('option',label,select).value=value;if(items.some(([v])=>v===old))select.value=old;};
  const refreshFilters=()=>{options(school,[['',L('כל בתי הספר','جميع المدارس')],...Array.from(new Map(data.activities.map(a=>[String(a.schoolId??a.school),arabic?schoolNameArabic(a.schoolId,a.school):a.school])).entries())]);options(group,[['',L('כל הקבוצות','جميع المجموعات')],...Array.from(new Set(data.activities.map(a=>String(a.classGroup??'')).filter(Boolean))).map(v=>[v,arabic?classNameArabic(v):v])]);options(state,[['',L('כל הסטטוסים','جميع الحالات')],['draft',L('טיוטה','مسودة')],['submitted',L('הוגש','تم التسليم')],['archive',L('בארכיון','في الأرشيف')],...(data.admin?[['deleted',L('נמחק','محذوف')]]:[])]);options(sort,[['default',L('מיון לפי פעילות','الترتيب حسب النشاط')],['recent',L('עדכון אחרון','آخر تحديث')]]);for(const [el,he,ar] of [[school,'בית ספר','المدرسة'],[group,'קבוצה','المجموعة'],[state,'סטטוס','الحالة'],[sort,'מיון','الترتيب']])el.setAttribute('aria-label',L(he,ar));};refreshFilters();
  const results = element('div','',panel);results.className='pm-results';
  const expand=button('פתח הכל',()=>results.querySelectorAll('.pm-activity').forEach(r=>r.open=true),filters);const collapse=button('סגור הכל',()=>results.querySelectorAll('.pm-activity').forEach(r=>r.open=false),filters);
  const refreshLabels=()=>{expand.textContent=L('פתח הכל','فتح الكل');collapse.textContent=L('סגור הכל','إغلاق الكل');const settings=root.querySelector('.pm-settings summary');if(settings)settings.textContent=L('לוגואים','الشعارات');};refreshLabels();
  search.value = previous?.query ?? '';
  const selections = { school, group, state, sort };
  for (const [name, control] of Object.entries(selections)) {
    const value = previous?.filters?.[name];
    if (Array.from(control.options).some(option => option.value === value)) control.value = value;
  }
  function captureSelection() {
    return {
      query: search.value,
      filters: Object.fromEntries(Object.entries(selections).map(([name, control]) => [name, control.value])),
      expanded: new Set(Array.from(results.querySelectorAll('.pm-activity[open]'), row => row.dataset.activityId)),
      scrollTop: window.scrollY,
    };
  }

  function render(expanded = null) {
    results.replaceChildren();
    const query = search.value.trim().toLocaleLowerCase();
    const count = activity => activity.posters.filter(p=>!p.deleted).length;
    const all=data.activities.flatMap(a=>a.posters.filter(p=>!p.deleted));stats.replaceChildren();for(const [n,label] of [[data.activities.length,L('פעילויות','أنشطة')],[all.length,L('פוסטרים','ملصقات')],[all.filter(p=>!p.archived&&!p.submittedAt).length,L('טיוטות','مسودات')],[all.filter(p=>!p.archived&&p.submittedAt).length,L('הוגשו','تم تسليمها')],[all.filter(p=>p.archived).length,L('בארכיון','في الأرشيف')]]){const tile=element('div','',stats);element('strong',String(n),tile);element('span',label,tile);}
    const latest=a=>Math.max(0,...a.posters.filter(p=>!p.deleted).map(p=>Date.parse(p.updatedAt)||0));
    const ordered = [...data.activities].sort((a,b)=>sort.value==='recent'?latest(b)-latest(a):Number(count(b)>0)-Number(count(a)>0));
    for (const activity of ordered) {
      if(school.value&&String(activity.schoolId??activity.school)!==school.value||group.value&&String(activity.classGroup??'')!==group.value)continue;
      const matching = activity.posters.filter(p => matchesPosterStatus(p, state.value, data.admin)).filter((poster) =>
        [poster.title, poster.participants, poster.code].some((value) => String(value ?? '').toLocaleLowerCase().includes(query)));
      if ((query||state.value) && !matching.length) continue;
      if(sort.value==='recent')matching.sort((a,b)=>(Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0));
      const row = element('details', '', results);
      row.className='pm-activity';row.dataset.activityId = activity.id;
      row.open = expanded ? expanded.has(activity.id) : data.activities.length === 1 || Boolean(query||state.value||school.value||group.value);
      row.classList.toggle('no-posters', count(activity)===0);
      const summary=element('summary','',row);const heading=element('span','',summary);heading.className='pm-heading';element('strong',(arabic?schoolNameArabic(activity.schoolId,activity.school):activity.school)||activity.id,heading);element('small',[arabic?classNameArabic(activity.grade??''):activity.grade,arabic?classNameArabic(activity.classGroup??''):activity.classGroup,t('טכנולוגיות החלל')].filter(Boolean).join(' · '),heading);element('span',String(matching.length)+' '+t('פוסטרים'),summary).className='pm-count';
      if(!count(activity))element('span',arabic?'لم يبدأ بعد':'טרם התחילו',summary).className='empty-poster-status';
      const idLine = element('div', '', row);
      idLine.className = 'poster-activity-id';
      element('span', t('מזהה פעילות') + ':', idLine);
      const identifier = element('bdi', activity.id, idLine);
      identifier.dir = 'ltr';identifier.title=activity.id;
      const copy = button('העתק', async () => {
        try {
          await navigator.clipboard.writeText(activity.id);
          copy.textContent = t('הועתק');
          clearTimeout(copy.resetTimer);
          copy.resetTimer = setTimeout(() => { copy.textContent = t('העתק'); }, 1500);
        } catch (error) {
          showError(error);
        }
      }, idLine);
      copy.setAttribute('aria-label', t('העתקת מזהה פעילות'));
      if (data.code && state.value !== 'deleted') entry.create(row, activity.id);
      for (const poster of matching) {
        const card = element('article', '', row);
        card.className='pm-card';const top=element('div','',card);top.className='pm-card-top';element('h2',poster.title||t('פוסטר ללא שם'),top);const badge=element('span',t(poster.deleted?'נמחק':poster.archived?'בארכיון':poster.submittedAt?'הוגש':'טיוטה'),top);badge.className='pm-status '+(poster.archived?'archive':poster.submittedAt?'submitted':'draft');const code=button('העתקת קוד',()=>copyCode(poster.code),top);code.textContent=String(poster.code??'')+' ⧉';code.className='pm-code';code.setAttribute('aria-label',t('העתקת קוד'));const meta=element('p',[poster.participants,new Date(poster.updatedAt).toLocaleString(arabic?'ar':'he-IL')].filter(Boolean).join(' · '),card);meta.className='pm-meta';const bar=element('div','',card);bar.className='pm-button-row';
        if (!poster.deleted) {
          mountPosterDetails(card, 'spacetech', poster, activity, () => posterRequest('load', { id:poster.id }, staff), () => staff?.bearer, arabic);
          button('צפייה', () => openFromManagement(poster.id, 'view', captureSelection()).catch(showError), bar,true);
          if (!poster.archived) button('עריכה', () => openFromManagement(poster.id, 'edit', captureSelection()).catch(showError), bar);
          managementPdfButton(bar, () => openFromManagement(poster.id, 'pdf', captureSelection()).catch(showError), {posterId: poster.id});
          if (!poster.archived) entry.share(card, bar, poster.id);


        }
        const actions = posterActions(poster, data.admin);
        const menu=element('details','',bar);menu.className='pm-menu';const trigger=element('summary','⋯',menu);trigger.setAttribute('aria-label',L('פעולות נוספות','إجراءات إضافية'));const menuBody=element('div','',menu);menuBody.className='pm-menu-body';
        for (const [action, label] of actions) {
          button(label, async (event) => {
            if (!confirm(t(label) + ' – ' + t('להמשיך?'))) return;
            const control = event.currentTarget;
            control.disabled = true;
            try {
              const updated = await posterRequest(action, { id: poster.id }, staff);
              notifyManagementChanged();
              // The RPC returns the authoritative status. Keep the management
              // screen, filters, open activities and scroll position intact.
              const index = activity.posters.findIndex(item => item.id === poster.id);
              if (index !== -1) {
                if (!data.admin && (action==='delete' || updated.deleted)) activity.posters.splice(index, 1);
                else activity.posters[index] = { ...activity.posters[index], ...updated };
              }
              const expanded = new Set(Array.from(results.querySelectorAll('.pm-activity[open]'), item => item.dataset.activityId));
              const scrollTop = window.scrollY;
              render(expanded);
              window.scrollTo(0, scrollTop);
            } catch (error) {
              showError(error);
              control.disabled = false;
            }
          }, menuBody).classList.toggle('pm-danger',action==='delete');
        }
      }
    }
    if (!results.childElementCount) element('p', t('לא נמצאו פעילויות או פוסטרים מתאימים.'), results);
  }
  search.addEventListener('input', () => render());
  for(const filter of [school,group,state,sort])filter.addEventListener('change',()=>render());
  render(previous?.expanded);
  if (previous?.scrollTop) window.scrollTo(0, previous.scrollTop);
  managementLanguageRefresh = () => {refreshFilters();refreshLabels();render(new Set(Array.from(results.querySelectorAll('.pm-activity[open]'),row=>row.dataset.activityId)));};
}

let stopResearchSuggestions;

async function openPoster(poster, access, back, readOnly = false, useCloud = false, ownsLoad) {
  if (!ownsLoad) return PosterWorkspace.load(current => openPoster(poster, access, back, readOnly, useCloud, current));
  if (!ownsLoad()) return;
  stopResearchSuggestions?.();
  window.posterSubmit=null;
  if (poster.sandbox) mountSandboxBanner(arabic ? 'ar' : 'he');
  else removeSandboxBanner();
  let logoGeneration=0;
  async function updateSchoolLogo(current=poster) {
    const generation=++logoGeneration;
    const shared = current.schoolId ? await sharedPosterLogo(poster.id, access).catch(() => null) : null;
    const hash = shared?.shared ? shared.logo : current.schoolLogo;
    const source = cloudDraft.images.logo || (hash && current.schoolId
      ? await schoolLogoMedia(current.schoolId, access, poster.id, Boolean(shared?.shared)).download(hash)
      : null);
    if (ownsLoad() && generation === logoGeneration) await editor.schoolLogo(source);
  }
  window.refreshSchoolLogo=async()=>updateSchoolLogo(await posterRequest('load',{id:poster.id},access));
  const defaults = posterIdentityDefaults(poster);
  const media = createPosterMedia(poster.id, access);
  const cloudDraft = await decodePosterState(poster.state, media);
  if (!ownsLoad()) return;
  if (!temporaryDrafts.has(access)) temporaryDrafts.set(access, new Map());
  const localDrafts = temporaryDrafts.get(access);
  const durable = readOnly || poster.archived ? null
    : await recoveryKey(poster.id, access)
      .then(key => drafts.recovery('spacetech', poster.id, key)).catch(() => null);
  const backup = readOnly || poster.archived ? null : localDrafts.get(poster.id)
    ?? await durable?.read().catch(() => null)
    ?? await drafts.read(poster.id).catch(() => null);
  if (!ownsLoad()) return;
  let draft = cloudDraft;
  let pendingBackup = false;
  if (!useCloud && backup?.pending) {
    if (backup.revision === poster.revision) {
      pendingBackup = true;
      if (pendingBackup) draft = backup.draft;
    } else {
      alert(t('גרסת הענן השתנתה. הטיוטה המקומית נשמרה בנפרד.'));
      localDrafts.set(poster.id + ':conflict', backup);
    }
  }
  const savedLanguage = draft.language;
  const requestedLanguage = new URLSearchParams(location.search).get('lang');
  const languageOverride = !access.bearer && ['he', 'ar'].includes(requestedLanguage);
  const resolvedLanguage = languageOverride ? requestedLanguage : posterLanguage(draft, arabic ? 'ar' : 'he');
  setPosterLanguage(resolvedLanguage === 'ar');
  draft = preparePosterRoster(draft, poster.groupMembers ?? poster.participants);
  let spaceMeeting=null;
  const researchSession = loadGroupSession('spacetech');
  if (!poster.sandbox && !poster.archived &&
      (access.bearer || (researchSession?.posterId === poster.id && researchSession.researchWorkspace))) {
    const research = await researchGroupForPoster({ program:'spacetech' }, poster.id, access).catch(() => null);
    if (!ownsLoad()) return;
    if (research?.linked) {
      spaceMeeting=research.spaceMeeting;
      const profileUrl = new URL('../programs/spacetech.json', import.meta.url);
      const researchProfile = await fetch(profileUrl).then(response => response.json());
      if (!ownsLoad()) return;
      if(readOnly || !spaceMeeting || spaceMeeting>=8) draft = recordProposalImports(draft, prefillResearchPoster(researchProfile, draft, research));
      if (research.name && !Object.hasOwn(draft.research ?? {}, 'identity-0')) {
        draft.research = { ...draft.research, 'identity-0': research.name };
      }
      draft.researchTransfer ??= {};
      draft.researchTransfer.proposalAudience = research.proposal?.audience ?? '';
    }
  }
  window.researchWorksheet?.setMeeting(readOnly?null:spaceMeeting);
  const beforeResearch = draft;
  const limits = window.researchWorksheet?.limits ?? {};
  if (!readOnly && !poster.archived && draft.research && !window.researchWorksheet?.posterLocked) draft = prefillSpacePoster(draft, resolvedLanguage, limits);
  const { researchSuggestions, ...transferred } = draft;
  draft = transferred;
  const transferredAnswers = JSON.stringify(beforeResearch.values) !== JSON.stringify(draft.values);
  language.disabled=Boolean(readOnly||poster.archived);
  toolbar.replaceChildren();
  const indicator = toolbarKit.posterIdBox(toolbar, poster.code);
  function setIndicator(key){indicator.dataset.conflicted=String(conflicted);indicator.dataset.statusKey=key;indicator.dataset.tone=toolbarKit.statusTone(key);indicator.textContent=t(key)}
  const retry = button('ניסיון שמירה מחדש', () => editor.save(), toolbar);
  retry.hidden = true;
  let conflicted = false;
  const reconcile = button('פתיחת גרסת הענן', async () => {
    if (!confirm(t('לפתוח את גרסת הענן? הטיוטה המקומית תישמר בנפרד.'))) return;
    try {
      // Stop new edits and autosaves while selecting the authoritative version.
      reconcile.disabled = true;
      document.getElementById('sp').inert = true;
      document.getElementById('poster').inert = true;
      await editor.flush();
      await saveQueue;
      await localQueue;
      const local = localDrafts.get(poster.id);
      if (local?.pending) localDrafts.set(poster.id + ':conflict', local);
      if (!ownsLoad()) return;
      await PosterWorkspace.load(async current => {
        const latest = await posterRequest('load', { id: poster.id }, access);
        if (current()) await openPoster(latest, access, back, readOnly, true, current);
      });
    } catch (error) {
      console.error('Poster cloud reconciliation failed', error);
      setIndicator(messages[error.message] ?? messages.network);
      document.getElementById('sp').inert = Boolean(readOnly);
      document.getElementById('poster').inert = Boolean(readOnly);
      reconcile.disabled = false;
    }
  }, toolbar);
  reconcile.hidden = true;
  const preserved = readOnly || poster.archived ? null : localDrafts.get(poster.id + ':conflict') ?? await drafts.read(poster.id + ':conflict').catch(() => null);
  if (preserved?.draft) {
    button('צפייה בטיוטה המקומית', async () => {
      await editor.flush();
      await saveQueue;
      if (editor.hasUnsavedChanges() && !confirm(t('לעבור לתצוגת הטיוטה המקומית?'))) return;
      const current = localDrafts.get(poster.id + ':conflict') ?? await drafts.read(poster.id + ':conflict').catch(() => null);
      if (!ownsLoad() || !current?.draft) return;
      toolbar.replaceChildren();
      element('strong', t('טיוטה מקומית – תצוגה בלבד'), toolbar);
      button('חזרה', async () => {
        try {
          if (!ownsLoad()) return;
          await PosterWorkspace.load(async current => {
            const latest = await posterRequest('load', { id: poster.id }, access);
            if (current()) await openPoster(latest, access, back, false, true, current);
          });
        } catch (error) {
          element('span', t(messages[error.message] ?? messages.network), toolbar);
        }
      }, toolbar);
      setPosterLanguage(posterLanguage(current.draft, arabic ? 'ar' : 'he') === 'ar');
      await editor.open({ id: poster.id, draft: preparePosterRoster(current.draft), save, defaults, readOnly: true, ownsLoad });
    }, toolbar);
  }

  let saveQueue = Promise.resolve();
  waitForPosterSave = () => saveQueue;
  let localQueue = Promise.resolve();
  let latest = 0;
  function writeLocal(record) {
    const operation = localQueue.then(async () => {
      localDrafts.set(poster.id, record);
      if (record.pending) await durable?.write(record);
      else await durable?.remove(record.id);
    });
    localQueue = operation.catch(() => {});
    return operation;
  }
  let revision = poster.revision;
  function save(snapshot) {
    snapshot = { ...draft, ...snapshot, design: { ...draft.design, ...snapshot.design } };
    pendingSaves++;
    const sequence = ++latest;
    const local = { id: crypto.randomUUID(), revision, draft: snapshot, pending: true };
    // Keep the offline snapshot current while an older request is still in flight.
    const backup = writeLocal(local).then(() => true, () => false);
    const operation = saveQueue.then(async () => {
      if (!ownsLoad()) return;
      if(!conflicted)setIndicator('שומר...');
      retry.hidden = true;
      const backedUp = await backup && Boolean(durable);
      if (sequence === latest && local.revision !== revision) {
        local.revision = revision;
        await writeLocal(local).catch(() => {});
      }
      try {
        if (conflicted) throw new Error('conflict');
        const state = await encodePosterState(snapshot, media, poster.state?.media);
        if (!ownsLoad()) return;
        if (poster.state?.modules) state.modules = poster.state.modules;
        const saved = await posterRequest('save', { id: poster.id, revision, state }, access);
        if (access.bearer) notifyManagementChanged();
        revision = saved.revision;
        if (sequence === latest) {
          await writeLocal({ id:local.id, revision, draft:snapshot, pending:false }).catch(() => {});
          if (pendingBackup) {
            if (backup.storageId) await durable?.remove(backup.id, backup.storageId).catch(() => {});
            else await drafts.remove(poster.id).catch(() => {});
            pendingBackup = false;
          }
          if (ownsLoad() && !editor.hasUnsavedChanges()) setIndicator('נשמר');
        }
      } catch (error) {
        if (!ownsLoad()) throw error;
        conflicted = error.message === 'conflict';
        reconcile.hidden = !conflicted;
        retry.hidden = conflicted;
        setIndicator(conflicted
          ? (backedUp ? 'יש גרסה חדשה בענן. הטיוטה נשמרה בדפדפן.' : 'יש גרסה חדשה בענן. הטיוטה המקומית לא נשמרה.')
          : (messages[error.message] && ['denied', 'image'].includes(error.message)
            ? messages[error.message]
            : 'השמירה נכשלה – נסו שוב'));
        throw error;
      }
    });
    const tracked = operation.finally(() => { pendingSaves--; });
    saveQueue = tracked.catch(() => {});
    return tracked;
  }

  iconButton('חזרה', 'back', async (event) => {
    const control = event.currentTarget;
    control.disabled = true;
    try {
      await editor.flush();
      await saveQueue;
      if (!ownsLoad()) return;
      if (editor.hasUnsavedChanges() &&
          !confirm(t('יש שינויים שטרם נשמרו בענן. לחזור בכל זאת?'))) return;
      window.posterSubmit=null;window.refreshSchoolLogo=null;
      await editor.close({ flush: false });
      root.replaceChildren();
      await back();
    } catch (error) {
      showError(error);
    } finally {
      control.disabled = false;
    }
  }, toolbar);
  let submitting=false;
  window.posterSubmit=readOnly||poster.archived?null:async()=>{
    if (submitting || !ownsLoad() || !PosterWorkspace.confirmIncomplete()) return;
    submitting=true;
    const panel=document.getElementById('sp'),art=document.getElementById('poster');
    const languageControl=document.getElementById('poster-editor-language');
    const submit=document.getElementById('poster-submit'),message=document.getElementById('poster-submit-status');
    panel.inert=art.inert=true;document.getElementById('toolbar').inert=true;languageControl.disabled=true;submit.disabled=true;
    message.textContent=t('שומר ושולח...');
    try {
      await editor.flush();await saveQueue;
      if(editor.hasUnsavedChanges()||conflicted)throw new Error('unsaved');
      if (!ownsLoad()) return;
      const receipt=await posterRequest('submit',{id:poster.id,revision},access);
      if (!ownsLoad()) return;
      if(!receipt.submittedAt)throw new Error('network');
      message.textContent=t('הפוסטר נשמר ונשלח בהצלחה למערכת הניהול.');
      setIndicator('נשמר ונשלח');
    } catch(error) {
      message.textContent = error.message === 'unsaved'
        ? t('השמירה נכשלה – נסו שוב')
        : t(messages[error.message] ?? messages.network);
    } finally {
      submitting = false;
      if (ownsLoad()) {
        panel.inert = art.inert = document.getElementById('toolbar').inert = false;
        languageControl.disabled = submit.disabled = false;
      }
    }
  };
  await editor.open({ id: poster.id, draft, researchSuggestions, save, defaults, readOnly: readOnly || poster.archived, ownsLoad });
  if (!ownsLoad()) return;
  try {
    await updateSchoolLogo();
  } catch {
    if (ownsLoad()) {
      const warning = element('span',arabic ? 'تعذّر تحميل شعار المدرسة.' : 'לא ניתן לטעון את לוגו בית הספר.',toolbar);
      warning.setAttribute('role','status');
    }
  }
  if (!ownsLoad()) return;
  if (!readOnly && !poster.archived) {
    stopResearchSuggestions = watchResearchSuggestions(document.getElementById('fill-list'),
      () => window.researchWorksheet?.suggestions() ?? {}, () => arabic ? 'ar' : 'he',
      id => window.researchWorksheet?.markPosterEdited(id));
  }
  if (transferredAnswers || pendingBackup || (!access.bearer && !poster.archived && !readOnly && savedLanguage !== resolvedLanguage)) editor.markChanged();
}

window.addEventListener('online', () => editor.save());
async function start() {
  const params = new URLSearchParams(location.search);
  const view = params.get('view');
  if (view === 'management') return instructorEntry();
  if (view === 'create' && params.get('mode') === 'cloud') {
    const requestedLanguage = params.get('lang');
    if (['he','ar'].includes(requestedLanguage)) setPosterLanguage(requestedLanguage === 'ar');
    if (loadGroupSession('spacetech')?.session) { location.replace(groupGateUrl('poster', arabic ? 'ar' : 'he').href); return; }
    return createEntry();
  }
  const research = view === 'research';
  const group = params.get('mode') === 'cloud' && loadGroupSession('spacetech');
  if (group?.session) {
    const access = { session: group.session };
    try {
      return await PosterWorkspace.load(async ownsLoad => {
        const poster = await posterRequest('load', { id: group.posterId }, access);
        if (ownsLoad()) await openGroupPoster(poster, access, research, ownsLoad);
      });
    } catch (error) {
      if (error.message === 'denied') {
        clearGroupSession('spacetech');
        location.replace(groupGateUrl(research ? 'research' : 'poster', arabic ? 'ar' : 'he').href);
        return;
      }
      resumeEntry(research);
      showError(error);
      return;
    }
  }
  if (params.get('mode') === 'cloud') {
    location.replace(groupGateUrl(research ? 'research' : 'poster', arabic ? 'ar' : 'he').href);
  } else if (research) resumeEntry(true);
  else home();
}
start();

window.addEventListener('focus', () => window.refreshSchoolLogo?.().catch(() => {}));

function renderSchoolLogos(schools,parent=root) {
  const section=element('section','',parent);section.className='poster-school-logos';
  element('h2',t('לוגו בית הספר'),section);
  const label=element('label',t('בחירת בית הספר'),section);
  const select=element('select','',label);
  accessChoicesRefresh = schoolLogoSearch(section, label, select, schools, {
    isArabic: () => arabic,
    displayName: school => arabic ? schoolNameArabic(school.id, school.name) : school.name,
  });
  const preview=element('img','',section);preview.alt=t('תצוגה מקדימה של הלוגו');preview.hidden=true;
  const fileLabel=element('label',t('העלאת לוגו'),section);
  const input=element('input','',fileLabel);input.type='file';input.accept='image/png,image/jpeg,image/webp,image/gif,image/avif';
  const info=element('p','',section);info.setAttribute('role','status');
  let pending=null,generation=0;
  const media=new Map();
  const schoolMedia = (id, shared) => {
    const key = id + ':' + shared;
    if (!media.has(key)) media.set(key,schoolLogoMedia(id,staff,null,shared));
    return media.get(key);
  };
  async function show(){
    const token=++generation;pending=null;input.value='';preview.hidden=true;preview.removeAttribute('src');info.textContent='';
    const school=schools.find(s=>s.id===select.value);saveButton.disabled=true;
    input.disabled = !school;
    removeButton.disabled=!school?.logo;
    if (school && !school.logo) info.textContent = arabic ? 'لا يوجد شعار لهذه المدرسة' : 'טרם הועלה לוגו לבית הספר';
    try {if(school?.logo){const source=await schoolMedia(school.id,Boolean(school.shared)).download(school.logo);if(token===generation){preview.src=source;preview.hidden=false;}}}
    catch(error){if(token===generation)info.textContent=t(messages[error.message]??messages.network);}
  }
  input.addEventListener('change',async()=>{
    const file=input.files?.[0],token=++generation;
    if(!file)return;
    saveButton.disabled=true;
    if(file.size>8388608||!['image/png','image/jpeg','image/webp','image/gif','image/avif'].includes(file.type)){info.textContent=t(messages.image);return;}
    try {
      const source=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file)});
      if(token!==generation)return;pending=source;preview.src=source;preview.hidden=false;saveButton.disabled=false;info.textContent=t('הלוגו מוכן לשמירה.');
    }catch{info.textContent=t(messages.image);}
  });
  async function mutate(remove){
    const school=schools.find(s=>s.id===select.value),source=pending;
    if(!school||(!remove&&!source))return;
    select.disabled=input.disabled=saveButton.disabled=removeButton.disabled=true;
    info.textContent=t('שומר...');
    try{
      if(remove){await schoolLogoRequest('remove',{schoolId:school.id},staff);school.logo=null;}
      else {const hash=await schoolMedia(school.id,true).upload(source);await schoolLogoRequest('set',{schoolId:school.id,hash},staff);school.logo=hash;school.shared=true;}
      await show();info.textContent=t('הלוגו עודכן בכל הפוסטרים של בית הספר.');
    }catch(error){info.textContent=t(messages[error.message]??messages.network);saveButton.disabled=!pending;removeButton.disabled=!school.logo;}
    finally{select.disabled=false;input.disabled=!select.value;}
  }
  const actions = element('div', '', section);
  actions.className = 'pm-button-row';
  const saveButton=button('שמירת לוגו',()=>mutate(false),actions,true);
  const removeButton=button('הסרת לוגו',()=>mutate(true),actions);
  select.addEventListener('change',show);show();
}
