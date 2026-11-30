import { arabic, setArabic, translate as t, schoolNameArabic, classNameArabic, translateInterfaceText } from './language.js';
import { createPosterMedia, decodePosterState, encodePosterState, newToken, posterRequest, verifyPosterStaff, schoolLogoRequest, schoolLogoMedia, endPosterSession } from './transport.js';
import { saveGroupSession, saveStaffModuleContext, loadStaffModuleContext, moduleProgressSummary, clearGroupSession, loadGroupSession, clearStaffModuleContext, saveStaffSession, loadStaffSession, clearStaffSession, saveResumeContext, peekResumeContext, takeResumeContext, clearResumeContext } from './group-session.js';

import { dashboardLogin, staffSessionScope } from './dashboard-login.js';
import { moduleUrl, appBasePath } from '../base-path.js';
import { groupGateUrl, mountGroupHeader } from '../../spacetech/group-header.js';
import { receiveManagement } from './management-handoff.js';
import { startBoundSession } from './bound-session.js';
import { createEncryptedRecovery } from './secure-recovery.js';
import { retainLockedSession } from './retained-session.js';
import { prepareArchivedPoster } from './activity-archive.js?v=2';

const root = document.getElementById('poster-access-content');
const status = document.getElementById('poster-access-status');
const homeTitle = window.posterProfile.brand.title;
const title = document.getElementById('poster-access-title');
const editor = window.posterEditor;
const recovery = new WeakMap();
let activePoster = null;
let leaving = false;
let idleLifecycle = null;
let showingArchive = false;
let groupHeader = null;
const profile = window.posterProfile;
const sharedModules = profile.studentWorkspace?.modules ?? ['research','poster','prompt','pitch','presentation'].filter(id=>profile.modules?.[id]);
const brandName = profile.brand.title.split('|')[0].trim();

async function endCloudSession({ preserveResume = false, clearAuth = true } = {}) {
  if (leaving) return;
  leaving = true;
  idleLifecycle?.stop({ clearTimestamp: clearAuth });
  idleLifecycle = null;
  const subject = activePoster;
  const identity = subject?.access || staff;
  const revoke = identity
    ? posterRequest('session_end',subject ? {id:subject.id} : {},identity).catch(()=>{})
    : Promise.resolve();
  activePoster = null;
  staff = null;
  if (subject) recovery.delete(subject.access);
  window.posterSubmit = null;
  window.refreshSchoolLogo = null;
  clearGroupSession(window.posterProfile.program);
  clearStaffModuleContext(window.posterProfile.program);
  if (!preserveResume) clearResumeContext(window.posterProfile.program);
  if (clearAuth) clearStaffSession({requireReauth:Boolean(identity?.bearer)});
  document.body.hidden = true;
  await Promise.race([revoke,new Promise(resolve=>setTimeout(resolve,1500))]);
  if (subject?.access.session) {
    await Promise.race([
      endPosterSession(subject.id, subject.access.session).catch(() => {}),
      new Promise(resolve => setTimeout(resolve, 1500)),
    ]);
  }
  const destination = new URL(location.href);
  if(identity?.bearer)destination.searchParams.set('view','management');
  else destination.searchParams.delete('view');
  destination.searchParams.delete('handoff');
  location.replace(destination.href);
}

window.addEventListener('pagehide', () => { idleLifecycle?.stop();document.body.hidden = true; });
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

function beginIdleLifecycle() {
  idleLifecycle?.stop();
  const identity = activePoster?.access || staff;
  if (!identity) return;
  idleLifecycle = startBoundSession({
    scope: identity.bearer ? staffSessionScope(identity.bearer) : `${profile.program}:${activePoster.id}`,
    request: action => posterRequest(action, activePoster ? {id:activePoster.id} : {}, identity),
    getLanguage: () => arabic ? 'ar' : 'he',
    beforeLock: async () => {
      if (!activePoster) return true;
      await editor.flush();
      await waitForPosterSave();
      return !editor.hasUnsavedChanges();
    },
    onLock: async ({reason}) => {
      const subject = activePoster;
      if (subject&&reason!=='exit') {
        saveResumeContext(profile.program, {
          posterId: subject.id,
          moduleId: 'poster',
          language: arabic ? 'ar' : 'he',
          readOnly: Boolean(subject.readOnly),
          actor: subject.access.bearer ? 'staff' : 'student',
        });
      }
      if(subject&&reason!=='exit'&&subject.safeToLeave===false){
        const identity=subject.access;
        await posterRequest('session_end',{id:subject.id},identity).catch(()=>{});
        clearGroupSession(profile.program);
        if(identity.bearer)clearStaffSession({requireReauth:true});
        await retainLockedSession({
          program:profile.program,posterId:subject.id,access:identity,
          getLanguage:()=>arabic?'ar':'he',request:posterRequest,
          onResume:()=>{if(identity.bearer)staff=identity;beginIdleLifecycle();},
        });
        return;
      }
      await endCloudSession({ preserveResume: reason!=='exit', clearAuth: true });
    },
  });
}

async function recheckAccess(refreshManagement = false) {
  const subject = activePoster;
  const currentStaff = staff;
  if (!subject && !currentStaff) return;
  try {
    if (subject) await posterRequest('load', { id: subject.id }, subject.access);
    else {
      await verifyPosterStaff(currentStaff.bearer);
      if (refreshManagement && currentStaff === staff && !activePoster && !showingArchive) await manage();
    }
  } catch (error) {
    if (['login', 'denied'].includes(error.message) &&
        (subject ? subject === activePoster : !activePoster && currentStaff === staff)) {
      if (idleLifecycle) await idleLifecycle.lock('idle');
      else await endCloudSession();
    }
  }
}
setInterval(() => { void recheckAccess(false); }, 60000);
window.addEventListener('focus', () => { void recheckAccess(true); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void recheckAccess(true);
});
const toolbar = document.createElement('div');
toolbar.className = 'poster-cloud-toolbar';
document.querySelector('#toolbar .poster-nav').append(toolbar);

const messages = {
  code: 'הקוד לא נמצא או שאינו זמין. בדקו אותו ונסו שוב.',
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
let waitForPosterSave = () => Promise.resolve();
window.addEventListener('poster:dirty',()=>{const el=toolbar.querySelector('[role=status]');if(el&&el.dataset.conflicted!=='true'){el.dataset.statusKey='שומר...';el.textContent=t('שומר...');}});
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
    await endCloudSession({ clearAuth: true });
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
  if (arabic) url.searchParams.delete('lang');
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
  accessRoot.lang = toolbar.lang = arabic ? 'ar' : 'he';
  const homeLabel = arabic ? 'العودة إلى الصفحة الرئيسية' : 'חזרה לדף הבית';
  for (const link of [editorHome]) {
    link.title = homeLabel;
    link.setAttribute('aria-label', homeLabel);
  }
}
syncLanguageControls();
function setPosterLanguage(value) {
  const destination=new URL(location.href);
  if(value) destination.searchParams.set('lang','ar');else destination.searchParams.delete('lang');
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
  for(const control of toolbar.querySelectorAll('[data-translation-key]'))control.textContent=t(control.dataset.translationKey);
  for(const control of toolbar.querySelectorAll('[data-poster-code]'))control.textContent=t('קוד הפוסטר')+': '+control.dataset.posterCode;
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

function button(text, action, parent = root, primary = false) {
  const control = element('button', t(text), parent);
  control.type = 'button';
  control.dataset.translationKey = text;
  if (primary) control.dataset.primary = '';
  control.addEventListener('click', action);
  return control;
}

function screen(heading, back) {
  groupHeader?.remove();groupHeader=null;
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
    const back = root.querySelector('[data-back]');
    if (back) back.disabled = true;
    submitButton.disabled = true;
    status.textContent = '';
    try {
      await action();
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
  button('יצירת פוסטר חדש', createEntry, actions, true);
  button('המשך עבודה על פוסטר', resumeEntry, actions, true);
  if (profile.modules?.research) button('שאלות חקר', ()=>location.assign(groupGateUrl('research',arabic?'ar':'he',profile.program).href),actions,true);
  button('כניסת מדריכים', instructorEntry, actions);
}

function codeForm(heading, caption, pattern, length, action) {
  screen(heading, new URLSearchParams(location.search).get('view') === 'create' ? () => location.assign(groupGateUrl('poster',arabic?'ar':'he',profile.program).href) : home);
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
  const requestId = crypto.randomUUID();
  let created;
  submit(form, 'יצירת פוסטר', async () => {
    created ??= await posterRequest('create', { requestId, ticket, activityId: activity.value, participants: [] }, access);
    rememberGroupSession(created, access);
    await openPoster(created, access, home);
    document.querySelector('[data-tab="students"]').click();
    document.querySelector('#pcf input')?.focus();
  });
}

function resumeEntry() {
  codeForm('המשך עבודה על פוסטר', 'קוד הפוסטר', '[1-9][0-9]{5}', 6, async (code) => {
    const access = { session: newToken() };
    const poster = await posterRequest('resume', { code }, access);
    rememberGroupSession(poster, access);
    const resumed = takeResumeContext(profile.program, poster.id);
    if (resumed?.moduleId && resumed.moduleId !== 'poster') {
      const url = new URL(moduleUrl(profile.program, resumed.moduleId), location.origin);
      url.searchParams.set('mode', 'cloud');
      url.searchParams.set('lang', resumed.language || (arabic ? 'ar' : 'he'));
      location.assign(url.pathname + url.search);
      return;
    }
    await openPoster(poster, access, home);
  });
}

function rememberGroupSession(poster, access) {
  // Staff tokens must not be persisted as student group sessions.
  if (!access?.session || access.bearer) return;
  saveGroupSession({
    program: window.posterProfile.program,
    posterId: poster.id,
    session: access.session || null,
    bearer: null,
    title: poster.title || poster.state?.values?.['poster-project'] || '',
    revision: poster.revision || 0,
  });
}

function openGroupHub() {
  const language = arabic ? 'ar' : 'he';
  const url = new URL(moduleUrl(window.posterProfile.program, 'hub'), location.origin);
  if (language === 'ar') url.searchParams.set('lang', 'ar');
  url.searchParams.set('mode', 'cloud');
  location.assign(url.pathname + url.search);
}

function openStaffModule(poster, moduleId, readOnly) {
  saveStaffModuleContext({
    program: window.posterProfile.program,
    posterId: poster.id,
    bearer: staff.bearer,
    title: poster.title || '',
    moduleId,
    readOnly,
  });
  const language = arabic ? 'ar' : 'he';
  const url = new URL(moduleUrl(window.posterProfile.program, moduleId), location.origin);
  if (language === 'ar') url.searchParams.set('lang', 'ar');
  url.searchParams.set('mode', 'cloud');
  url.searchParams.set('actor', 'staff');
  location.assign(url.pathname + url.search);
}

async function resumeStaffWork(token) {
  const context = peekResumeContext(profile.program);
  if (!context || context.actor !== 'staff') return false;
  const poster = await posterRequest('load', { id: context.posterId }, { bearer: token });
  takeResumeContext(profile.program, poster.id);
  staff = { bearer: token };
  if (context.moduleId && context.moduleId !== 'poster' && profile.modules?.[context.moduleId]) {
    openStaffModule(poster,context.moduleId,Boolean(context.readOnly));
    return true;
  }
  await openPoster(poster, staff, home, Boolean(context.readOnly));
  return true;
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
      context.program !== profile.program || !['view', 'pdf'].includes(context.mode)) {
    throw new Error('invalid');
  }
  const result = await prepareArchivedPoster(context, token);
  if (!result.poster?.archived) throw new Error('denied');
  showingArchive = true;
  const requestedLanguage = params.get('lang');
  if (requestedLanguage === 'he' || requestedLanguage === 'ar') setPosterLanguage(requestedLanguage === 'ar');
  activePoster = null;
  window.posterSubmit = null;
  window.posterOpenPrompt = null;
  window.refreshSchoolLogo = async () => editor.schoolLogo(result.schoolLogo);
  toolbar.replaceChildren();
  element('strong', arabic ? 'نسخة الأرشيف · للعرض فقط' : 'עותק בארכיון · תצוגה בלבד', toolbar);
  button(arabic ? 'العودة إلى الأرشيف' : 'חזרה לארכיון', () => {
    try { if (window.opener && !window.opener.closed) { window.opener.focus(); window.close(); return; } } catch {}
    location.assign(appBasePath());
  }, toolbar);
  button('PDF', async () => window.producePdf(), toolbar);
  await editor.open({ id: result.poster.id, draft: result.draft, readOnly: true });
  await editor.schoolLogo(result.schoolLogo);
  if (context.mode === 'pdf') await window.producePdf();
  return true;
}

async function instructorEntry() {
  staff = null;
  screen('כניסת מדריכים', home);
  const saved = loadStaffSession()?.bearer;
  if (saved) {
    try {
      await verifyPosterStaff(saved);
      staff = { bearer: saved };
      beginIdleLifecycle();
      if (await openArchivedPosterFromUrl(saved)) return;
      if (await resumeStaffWork(saved)) return;
      await manage();
      return;
    } catch {
      clearStaffSession();
      staff = null;
    }
  }
  const form = element('form');
  element('p', t('התחברות באמצעות חשבון דשבורד תעשיידע.'), form);
  submit(form, 'התחברות דרך הדשבורד', async () => {
    try {
      const token = await dashboardLogin({forceReauth:peekResumeContext(profile.program)?.actor==='staff'});
      await verifyPosterStaff(token);
      saveStaffSession(token);
      staff = { bearer: token };
      beginIdleLifecycle();
      if (await openArchivedPosterFromUrl(token)) return;
      if (await resumeStaffWork(token)) return;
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

async function openFromManagement(id, mode) {
  const managementArabic=arabic;
  const poster = await posterRequest('load', { id }, staff);
  const back=async()=>{setPosterLanguage(managementArabic);await manage();};
  await openPoster(poster, staff, back, mode !== 'edit');
  if (mode === 'pdf') await window.producePdf();
}

async function manage() {
  activePoster=null;
  beginIdleLifecycle();
  showingArchive = false;
  const data = await posterRequest('manage', {}, staff);
  try {data.logoSchools=(await schoolLogoRequest('list',{},staff)).schools;} catch(error) {if(error.message!=='denied')throw error;data.logoSchools=[];}
  renderManagement(data);
}

function renderManagement(data, previous = null) {
  screen('ניהול הפוסטרים שלי', home);
  const returnCourses = () => { staff=null; clearStaffModuleContext(profile.program); try {if(window.opener&&!window.opener.closed){window.opener.focus();window.close();return;}}catch{} location.assign(appBasePath()+'?lang='+(arabic?'ar':'he')); };
  button(arabic?'العودة إلى البرامج':'חזרה לקורסים',returnCourses);
  button('יציאה',()=>{void (idleLifecycle?idleLifecycle.lock('exit'):endCloudSession({clearAuth:true}));});
  const navigation=element('div','');navigation.className='pm-button-row';
  for(const control of Array.from(root.querySelectorAll(':scope > button')))navigation.append(control);
  element('p', data.name);
  const L=(he,ar)=>arabic?ar:he;
  if(data.logoSchools?.length){const settings=element('details','');settings.className='pm-settings';element('summary',L('הגדרות פעילות · לוגו בית הספר','إعدادات النشاط · شعار المدرسة'),settings);renderSchoolLogos(data.logoSchools,settings);}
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
  const refreshFilters=()=>{options(school,[['',L('כל בתי הספר','جميع المدارس')],...Array.from(new Map(data.activities.map(a=>[String(a.schoolId??a.school),arabic?schoolNameArabic(a.schoolId,a.school):a.school])).entries())]);options(group,[['',L('כל הקבוצות','جميع المجموعات')],...Array.from(new Set(data.activities.map(a=>String(a.classGroup??'')).filter(Boolean))).map(v=>[v,arabic?classNameArabic(v):v])]);options(state,[['',L('כל הסטטוסים','جميع الحالات')],['draft',L('טיוטה','مسودة')],['submitted',L('הוגש','تم التسليم')],['archive',L('בארכיון','في الأرشيف')]]);options(sort,[['default',L('מיון לפי פעילות','الترتيب حسب النشاط')],['recent',L('עדכון אחרון','آخر تحديث')]]);for(const [el,he,ar] of [[school,'בית ספר','المدرسة'],[group,'קבוצה','المجموعة'],[state,'סטטוס','الحالة'],[sort,'מיון','الترتيب']])el.setAttribute('aria-label',L(he,ar));};refreshFilters();
  const results = element('div','',panel);results.className='pm-results';
  const expand=button('פתח הכל',()=>results.querySelectorAll('.pm-activity').forEach(r=>r.open=true),filters);const collapse=button('סגור הכל',()=>results.querySelectorAll('.pm-activity').forEach(r=>r.open=false),filters);
  const refreshLabels=()=>{expand.textContent=L('פתח הכל','فتح الكل');collapse.textContent=L('סגור הכל','إغلاق الكل');const settings=root.querySelector('.pm-settings summary');if(settings)settings.textContent=L('הגדרות פעילות · לוגו בית הספר','إعدادات النشاط · شعار المدرسة');};refreshLabels();
  search.value = previous?.query ?? '';
  function render(expanded = null) {
    results.replaceChildren();
    const query = search.value.trim().toLocaleLowerCase();
    const count = activity => activity.posters.filter(p=>!p.deleted).length;
    const all=data.activities.flatMap(a=>a.posters.filter(p=>!p.deleted));stats.replaceChildren();for(const [n,label] of [[data.activities.length,L('פעילויות','أنشطة')],[all.length,L('פוסטרים','ملصقات')],[all.filter(p=>!p.archived&&!p.submittedAt).length,L('טיוטות','مسودات')],[all.filter(p=>!p.archived&&p.submittedAt).length,L('הוגשו','تم تسليمها')],[all.filter(p=>p.archived).length,L('בארכיון','في الأرشيف')]]){const tile=element('div','',stats);element('strong',String(n),tile);element('span',label,tile);}
    const latest=a=>Math.max(0,...a.posters.filter(p=>!p.deleted).map(p=>Date.parse(p.updatedAt)||0));
    const ordered = [...data.activities].sort((a,b)=>sort.value==='recent'?latest(b)-latest(a):Number(count(b)>0)-Number(count(a)>0));
    for (const activity of ordered) {
      if(school.value&&String(activity.schoolId??activity.school)!==school.value||group.value&&String(activity.classGroup??'')!==group.value)continue;
      const matching = activity.posters.filter(p=>data.admin || !p.deleted).filter(p=>!state.value||(p.archived?'archive':p.submittedAt?'submitted':'draft')===state.value).filter((poster) =>
        [poster.title, poster.participants, poster.code].some((value) => String(value ?? '').toLocaleLowerCase().includes(query)));
      if ((query||state.value) && !matching.length) continue;
      if(sort.value==='recent')matching.sort((a,b)=>(Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0));
      const row = element('details', '', results);
      row.className='pm-activity';row.dataset.activityId = activity.id;
      row.open = expanded ? expanded.has(activity.id) : Boolean(query||state.value||school.value||group.value);
      row.classList.toggle('no-posters', count(activity)===0);
      const summary=element('summary','',row);const heading=element('span','',summary);heading.className='pm-heading';element('strong',(arabic?schoolNameArabic(activity.schoolId,activity.school):activity.school)||activity.id,heading);element('small',[arabic?classNameArabic(activity.grade??''):activity.grade,arabic?classNameArabic(activity.classGroup??''):activity.classGroup,window.posterProfile.brand.title].filter(Boolean).join(' · '),heading);element('span',String(matching.length)+' '+t('פוסטרים'),summary).className='pm-count';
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
      for (const poster of matching) {
        const card = element('article', '', row);
        card.className='pm-card';const top=element('div','',card);top.className='pm-card-top';element('h2',poster.title||t('פוסטר ללא שם'),top);const badge=element('span',t(poster.archived?'בארכיון':poster.submittedAt?'הוגש':'טיוטה'),top);badge.className='pm-status '+(poster.archived?'archive':poster.submittedAt?'submitted':'draft');const code=button('העתקת קוד',()=>copyCode(poster.code),top);code.textContent=String(poster.code??'')+' ⧉';code.className='pm-code';code.setAttribute('aria-label',t('העתקת קוד'));const meta=element('p',[poster.participants,new Date(poster.updatedAt).toLocaleString(arabic?'ar':'he-IL')].filter(Boolean).join(' · '),card);meta.className='pm-meta';const bar=element('div','',card);bar.className='pm-actions';
        if (!poster.deleted) {
          button('צפייה', () => openFromManagement(poster.id, 'view').catch(showError), bar,true);
          if (!poster.archived) button('עריכה', () => openFromManagement(poster.id, 'edit').catch(showError), bar);
          button('PDF', () => openFromManagement(poster.id, 'pdf').catch(showError), bar);
          const progress = moduleProgressSummary(poster.modules || {});
          const moduleBar = element('div', '', card);
          moduleBar.className = 'pm-module-progress';
          for (const [moduleId, label] of [['research', 'חקר'], ['prompt', 'פרומפט'], ['pitch', 'פיץ׳'], ...(profile.program==='rokhim-olam'?[['presentation','פרזנטציה']]:[])]) {
            if (!window.posterProfile.modules?.[moduleId]) continue;
            const mark = progress[moduleId] ? '●' : '○';
            const moduleBtn = button(`${mark} ${t(label)}`, () => {
              openStaffModule(poster, moduleId, Boolean(poster.archived));
            }, moduleBar);
            moduleBtn.className = 'pm-module-btn';
          }
        }
        const actions = poster.deleted ? [['restore', 'שחזור']] : [...(!poster.archived ? [['rotate', 'החלפת קוד']] : []),
            ...(data.admin ? [poster.archived ? ['unarchive', 'הוצאה מהארכיון'] : ['archive', 'ארכוב']] : []), ['delete', 'מחיקה']];
        const menu=element('details','',bar);menu.className='pm-menu';const trigger=element('summary','⋯',menu);trigger.setAttribute('aria-label',L('פעולות נוספות','إجراءات إضافية'));const menuBody=element('div','',menu);menuBody.className='pm-menu-body';
        for (const [action, label] of actions) {
          button(label, async (event) => {
            if (!confirm(t(label) + ' – ' + t('להמשיך?'))) return;
            const control = event.currentTarget;
            control.disabled = true;
            try {
              const updated = await posterRequest(action, { id: poster.id }, staff);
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
  managementLanguageRefresh = () => {refreshFilters();refreshLabels();render(new Set(Array.from(results.querySelectorAll('.pm-activity[open]'),row=>row.dataset.activityId)));};
}

async function openPoster(poster, access, back, readOnly = false, useCloud = false) {
  showingArchive = false;
  window.posterSubmit=null;
  window.posterOpenPrompt=null;
  activePoster = { id: poster.id, access, readOnly };
  rememberGroupSession(poster, access);
  if (!recovery.has(access)) recovery.set(access, new Map());
  const drafts = recovery.get(access);
  let logoGeneration=0;
  let modulesBag = (poster.state?.modules && typeof poster.state.modules === 'object')
    ? structuredClone(poster.state.modules)
    : {};
  async function updateSchoolLogo(current=poster) {
    const generation=++logoGeneration;
    const source=current.schoolLogo && current.schoolId
      ? await schoolLogoMedia(current.schoolId,access,poster.id).download(current.schoolLogo) : null;
    if(generation===logoGeneration) await editor.schoolLogo(source);
  }
  window.refreshSchoolLogo=async()=>updateSchoolLogo(await posterRequest('load',{id:poster.id},access));
  const defaults=poster.schoolDefault===undefined?null:{
    'poster-school':{original:poster.schoolDefault,he:poster.schoolDefault,ar:schoolNameArabic(poster.schoolId,poster.schoolDefault)},
    'poster-class':{original:poster.classDefault,he:poster.classDefault,ar:classNameArabic(poster.classDefault??'')}
  };
  const media = createPosterMedia(poster.id, access);
  const cloudDraft = await decodePosterState(poster.state, media);
  const durableRecovery = createEncryptedRecovery(profile.program,poster.id,'poster');
  let diskBackup = null;
  if (!readOnly) {
    try {
      diskBackup = await durableRecovery.read();
    } catch {}
  }
  const memoryBackup = drafts.get(poster.id);
  const backup = readOnly ? null : (memoryBackup?.pending ? memoryBackup : diskBackup?.pending ? diskBackup : null);
  let draft = cloudDraft;
  let pendingBackup = false;
  if (!useCloud && backup?.pending) {
    if (backup.revision === poster.revision) {
      pendingBackup = confirm(t('יש שינויים מקומיים שטרם נשמרו בענן. לשחזר אותם?'));
      if (pendingBackup) draft = backup.draft;
    } else {
      alert(t('גרסת הענן השתנתה. הטיוטה המקומית נשמרה בנפרד.'));
      drafts.set(poster.id + ':conflict', backup);
    }
  }
  const savedLanguage=draft.language;
  const requestedLanguage=new URLSearchParams(location.search).get('lang');
  if(!access.bearer && ['he','ar'].includes(requestedLanguage)) setPosterLanguage(requestedLanguage==='ar');
  else if(savedLanguage==='ar'||savedLanguage==='he') setPosterLanguage(savedLanguage==='ar');
  else if(access.bearer || poster.revision>0){
    const authored=Object.entries(draft.values??{}).filter(([k])=>!['poster-school','poster-class'].includes(k)).map(([,v])=>String(v)).join(' ');
    const arCount=(authored.match(/[\u0600-\u06ff]/g)||[]).length, heCount=(authored.match(/[\u0590-\u05ff]/g)||[]).length;
    if(arCount||heCount)setPosterLanguage(arCount>heCount);
  }
  language.disabled=Boolean(readOnly||poster.archived);
  toolbar.replaceChildren();
  element('strong', t('קוד הפוסטר') + ': ' + poster.code, toolbar).dataset.posterCode=poster.code;
  const indicator = element('span', '', toolbar);
  function setIndicator(key){indicator.dataset.conflicted=String(conflicted);indicator.dataset.statusKey=key;indicator.textContent=t(key)}
  indicator.setAttribute('role', 'status');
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
      const local = drafts.get(poster.id);
      if (local?.pending) drafts.set(poster.id + ':conflict', local);
      const current = await posterRequest('load', { id: poster.id }, access);
      await openPoster(current, access, back, readOnly, true);
    } catch (error) {
      console.error('Poster cloud reconciliation failed', error);
      setIndicator(messages[error.message] ?? messages.network);
      document.getElementById('sp').inert = Boolean(readOnly);
      document.getElementById('poster').inert = Boolean(readOnly);
      reconcile.disabled = false;
    }
  }, toolbar);
  reconcile.hidden = true;
  const preserved = readOnly ? null : drafts.get(poster.id + ':conflict');
  if (preserved?.draft) {
    button('צפייה בטיוטה המקומית', async () => {
      await editor.flush();
      await saveQueue;
      if (editor.hasUnsavedChanges() && !confirm(t('לעבור לתצוגת הטיוטה המקומית?'))) return;
      const current = drafts.get(poster.id + ':conflict');
      if (!current?.draft) return;
      toolbar.replaceChildren();
      element('strong', t('טיוטה מקומית – תצוגה בלבד'), toolbar);
      button('חזרה', async () => {
        try {
          const current = await posterRequest('load', { id: poster.id }, access);
          await openPoster(current, access, back, false, true);
        } catch (error) {
          element('span', t(messages[error.message] ?? messages.network), toolbar);
        }
      }, toolbar);
      await editor.open({ id: poster.id, draft: current.draft, save, readOnly: true });
    }, toolbar);
  }

  let saveQueue = Promise.resolve();
  waitForPosterSave = () => saveQueue;
  let localQueue = Promise.resolve();
  let durableQueue = Promise.resolve();
  let latest = 0;
  function writeLocal(record) {
    const operation = localQueue.then(() => { if (!leaving) drafts.set(poster.id, record); });
    localQueue = operation.catch(() => {});
    return operation;
  }
  function writeDurable(record) {
    const operation = durableQueue.then(async () => {
      const stored = await durableRecovery.write({
        ...record,
        program: profile.program,
        posterId: poster.id,
        pending: true,
        savedAt: Date.now(),
      });
      if (stored === false) throw new Error('local_backup_failed');
      return true;
    });
    durableQueue = operation.catch(() => {});
    return operation;
  }
  function clearDurable() {
    const operation = durableQueue.then(async () => {
      await durableRecovery.remove();
    });
    durableQueue = operation.catch(() => {});
    return operation;
  }
  let revision = poster.revision;
  function save(snapshot) {
    const sequence = ++latest;
    if(activePoster?.id===poster.id)activePoster.safeToLeave=false;
    const local = { revision, draft: snapshot, pending: true };
    // Keep the offline snapshot current while an older request is still in flight.
    const backup = Promise.all([
      writeLocal(local).then(() => true, () => false),
      writeDurable(local).then(() => {
        if(sequence===latest&&activePoster?.id===poster.id)activePoster.safeToLeave=true;
        return true;
      }, () => false),
    ]).then(results => results.every(Boolean));
    const operation = saveQueue.then(async () => {
      if (leaving) return;
      if(!conflicted)setIndicator('שומר...');
      retry.hidden = true;
      const backedUp = await backup;
      if (sequence === latest && local.revision !== revision) {
        local.revision = revision;
        await writeLocal(local).catch(() => {});
      }
      try {
        if (conflicted) throw new Error('conflict');
        const state = await encodePosterState({ ...snapshot, modules: modulesBag }, media);
        if (leaving) return;
        const saved = await posterRequest('save', { id: poster.id, revision, state }, access);
        if(sequence===latest&&activePoster?.id===poster.id)activePoster.safeToLeave=true;
        revision = saved.revision;
        if (sequence === latest) {
          await writeLocal({ revision, draft: { ...snapshot, modules: modulesBag }, pending: false }).catch(() => {});
          await clearDurable().catch(() => {});
          if (!editor.hasUnsavedChanges()) setIndicator('נשמר');
        }
      } catch (error) {
        if (['denied','session_expired','login'].includes(error.message)) { void idleLifecycle?.lock('idle'); throw error; }
        conflicted = error.message === 'conflict';
        reconcile.hidden = !conflicted;
        retry.hidden = conflicted;
        setIndicator(conflicted
          ? (backedUp ? 'יש גרסה חדשה בענן. הטיוטה זמינה בחלון זה בלבד.' : 'יש גרסה חדשה בענן. הטיוטה המקומית לא נשמרה.')
          : (messages[error.message] && ['denied', 'image'].includes(error.message)
            ? messages[error.message]
            : 'השמירה נכשלה – נסו שוב'));
        throw error;
      }
    });
    saveQueue = operation.catch(() => {});
    return operation;
  }

  button('חזרה', async (event) => {
    const control = event.currentTarget;
    control.disabled = true;
    try {
      await editor.save();
      await saveQueue;
      if (editor.hasUnsavedChanges() &&
          !confirm(t('יש שינויים שטרם נשמרו בענן. לחזור בכל זאת?'))) return;
      window.posterSubmit=null;window.refreshSchoolLogo=null;
      if (access.session) {
        await endCloudSession();
        return;
      }
      activePoster = null;
      drafts.clear();
      await editor.close({ flush: false, clear: true });
      root.replaceChildren();
      await back();
    } catch (error) {
      showError(error);
    } finally {
      control.disabled = false;
    }
  }, toolbar);
  if (access.session) {
    button('מרחב העבודה', async () => {
      await editor.flush();
      await saveQueue;
      openGroupHub();
    }, toolbar);
  }
  button('יציאה',()=>{void (idleLifecycle?idleLifecycle.lock('exit'):endCloudSession());},toolbar);
  let submitting=false;
  window.posterSubmit=readOnly||poster.archived?null:async()=>{
    if(submitting)return;
    submitting=true;
    const panel=document.getElementById('sp'),art=document.getElementById('poster');
    const languageControl=document.getElementById('poster-editor-language');
    const submit=document.getElementById('poster-submit'),message=document.getElementById('poster-submit-status');
    panel.inert=art.inert=true;document.getElementById('toolbar').inert=true;languageControl.disabled=true;submit.disabled=true;
    message.textContent=t('שומר ושולח...');
    try {
      await editor.flush();await saveQueue;
      if(editor.hasUnsavedChanges()||conflicted)throw new Error('unsaved');
      const receipt=await posterRequest('submit',{id:poster.id,revision},access);
      if(!receipt.submittedAt)throw new Error('network');
      message.textContent=t('הפוסטר נשמר ונשלח בהצלחה למערכת הניהול.');
      setIndicator('נשמר ונשלח');
    } catch(error) {
      message.textContent=t(error.message==='unsaved'?'לא ניתן לשלוח לפני השלמת השמירה. הנתונים נשמרו בטיוטה.':(messages[error.message]??'השליחה נכשלה. הנתונים נשמרו, נסו שוב.'));
    } finally {submitting=false;panel.inert=art.inert=false;document.getElementById('toolbar').inert=false;languageControl.disabled=false;submit.disabled=false;}
  };
  await editor.open({ id: poster.id, draft, save, defaults:access.bearer?null:defaults, readOnly: readOnly || poster.archived });
  beginIdleLifecycle();
  if (access.session && !access.bearer) {
    groupHeader?.remove();
    groupHeader=mountGroupHeader({before:document.getElementById('toolbar'),active:'poster',language:arabic?'ar':'he',program:profile.program,brandName,modules:sharedModules,flush:async()=>{const ok=await editor.flush();await saveQueue;return ok&&!editor.hasUnsavedChanges()&&!conflicted;},switchLanguage:next=>{if((next==='ar')!==arabic)switchEditorLanguage();groupHeader.update('poster',next);}});
    window.posterOpenPrompt=()=>groupHeader.navigate(new URL(moduleUrl(profile.program,'prompt')+'?mode=cloud&lang='+(arabic?'ar':'he'),location.origin).href);
  }
  await updateSchoolLogo();
  if (pendingBackup || (!access.bearer && !poster.archived && !readOnly && !savedLanguage)) editor.markChanged();
}

window.addEventListener('online', () => editor.save());
async function enterRequestedView() {
  const view = new URLSearchParams(location.search).get('view');
  if (view === 'management') {
    const token = await receiveManagement();
    if (!token) { await instructorEntry(); return; }
    try {
      await verifyPosterStaff(token);
      saveStaffSession(token);
      staff = { bearer: token };
      beginIdleLifecycle();
      if (await openArchivedPosterFromUrl(token)) return;
      if (await resumeStaffWork(token)) return;
      await manage();
    } catch { staff = null; await instructorEntry(); }
    return;
  }
  if (view === 'home') { home();return; }
  if (view === 'create') { if(loadGroupSession(profile.program)?.session){location.replace(groupGateUrl('poster',arabic?'ar':'he',profile.program).href);return;}createEntry(); return; }
  const resume = peekResumeContext(profile.program);
  if (resume?.actor === 'staff') {
    const bearer = loadStaffSession()?.bearer;
    if (bearer) {
      try {
        await verifyPosterStaff(bearer);
        staff = { bearer };
        beginIdleLifecycle();
        if (await resumeStaffWork(bearer)) return;
      } catch {
        clearStaffSession();
        staff = null;
      }
    }
  }
  if(new URLSearchParams(location.search).get('actor')==='staff'){
    const context=loadStaffModuleContext(profile.program);
    if(context){
      try{
        await verifyPosterStaff(context.bearer);staff={bearer:context.bearer};
        const poster=await posterRequest('load',{id:context.posterId},staff);
        await openPoster(poster,staff,manage,context.readOnly);
        if(view==='research')window.researchWorksheet?.show();
        return;
      }catch{clearStaffModuleContext(profile.program);await instructorEntry();return;}
    }
    await instructorEntry();return;
  }
  const group = loadGroupSession(window.posterProfile.program);
  if (group?.session && !group.bearer) {
    try {
      const access = { session: group.session };
      const poster = await posterRequest('load', { id: group.posterId }, access);
      await openPoster(poster, access, home);
      return;
    } catch(error) { if(error.message==='denied')clearGroupSession(profile.program);else{resumeEntry();showError(error);return;} }
  }
  const savedStaff = loadStaffSession()?.bearer;
  if (savedStaff) {
    try {
      await verifyPosterStaff(savedStaff);
      staff = { bearer: savedStaff };
      beginIdleLifecycle();
      await manage();
      return;
    } catch {
      clearStaffSession();
      staff = null;
    }
  }
  if(profile.studentWorkspace?.sharedGroupCode){location.replace(groupGateUrl('poster',arabic?'ar':'he',profile.program).href);return;}
  home();
}
await enterRequestedView();



function renderSchoolLogos(schools,parent=root) {
  const section=element('section','',parent);section.className='poster-school-logos';
  element('h2',t('לוגו בית הספר'),section);
  const label=element('label',t('בחירת בית הספר'),section);
  const select=element('select','',label);
  for(const school of schools)element('option',arabic?schoolNameArabic(school.id,school.name):school.name,select).value=school.id;
  accessChoicesRefresh=()=>{for(const option of select.options){const school=schools.find(s=>s.id===option.value);option.textContent=arabic?schoolNameArabic(school.id,school.name):school.name}};
  const preview=element('img','',section);preview.alt=t('תצוגה מקדימה של הלוגו');preview.hidden=true;
  const fileLabel=element('label',t('העלאת לוגו'),section);
  const input=element('input','',fileLabel);input.type='file';input.accept='image/png,image/jpeg,image/webp,image/gif,image/avif';
  const info=element('p','',section);info.setAttribute('role','status');
  let pending=null,generation=0;
  const media=new Map();
  const schoolMedia=id=>{if(!media.has(id))media.set(id,schoolLogoMedia(id,staff));return media.get(id)};
  async function show(){
    const token=++generation;pending=null;input.value='';preview.hidden=true;preview.removeAttribute('src');info.textContent='';
    const school=schools.find(s=>s.id===select.value);saveButton.disabled=true;
    removeButton.disabled=!school?.logo;
    try {if(school?.logo){const source=await schoolMedia(school.id).download(school.logo);if(token===generation){preview.src=source;preview.hidden=false;}}}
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
      else {const hash=await schoolMedia(school.id).upload(source);await schoolLogoRequest('set',{schoolId:school.id,hash},staff);school.logo=hash;}
      await show();info.textContent=t('הלוגו עודכן בכל הפוסטרים של בית הספר.');
    }catch(error){info.textContent=t(messages[error.message]??messages.network);saveButton.disabled=!pending;removeButton.disabled=!school.logo;}
    finally{select.disabled=input.disabled=false;}
  }
  const saveButton=button('שמירת לוגו',()=>mutate(false),section,true);
  const removeButton=button('הסרת לוגו',()=>mutate(true),section);
  select.addEventListener('change',show);show();
}
