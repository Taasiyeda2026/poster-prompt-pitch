import {
  applyCourseUiTheme,
  moduleUrl,
  parseAppRoute,
  serviceWorkerScope,
  serviceWorkerUrl,
} from './base-path.js';
import {
  assertContract,
  enabledModules,
  loadModuleContent,
} from '../modules/contract.js';
import { mountShell } from '../modules/shell.js';
import { bindExistingSession, createModuleCloudApi } from './cloud/module-cloud.js';
import { loadGroupSession, loadStaffModuleContext, clearGroupSession, clearStaffModuleContext, clearStaffSession, saveResumeContext } from './cloud/group-session.js';
import { startBoundSession } from './cloud/bound-session.js';
import { staffSessionScope } from './cloud/dashboard-login.js';

const MODULE_LOADERS = {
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
  const profile = await readJson('programs/' + entry.profile);
  await applyCourseUiTheme(profile);
  if (!profile.modules?.[moduleId]) {
    status.textContent = 'המודול אינו מופעל בתוכנית.';
    return;
  }

  const language = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'he';
  document.documentElement.lang = language;
  document.documentElement.dir = 'rtl';

  const content = await loadModuleContent(profile, moduleId);
  const impl = await MODULE_LOADERS[moduleId]();
  assertContract(impl, moduleId);
  await impl.validate(content);

  let cloud = null;
  let groupTitle = '';
  let studentGroup = false;
  let binding = null;
  try {
    const staff = loadStaffModuleContext(program);
    if (staff && staff.moduleId && staff.moduleId !== moduleId) {
      // Keep staff context when navigating between modules of the same poster.
    }
    const studentSession = loadGroupSession(program)?.session;
    const explicitStaff=new URLSearchParams(location.search).get('actor')==='staff';
    binding = await bindExistingSession(program, { allowStaff: explicitStaff||!studentSession, requireStaff:explicitStaff });
    if (binding) {
      cloud = createModuleCloudApi({
        runtime: binding.runtime,
        access: binding.access,
        poster: binding.poster,
        moduleId,
        readOnly: binding.readOnly,
      });
      groupTitle = cloud.groupTitle;
      studentGroup = !binding.fromStaff && Boolean(binding.access.session);
    }
  } catch (error) {
    console.warn('Module cloud session unavailable', error);
  }

  if (program === 'spacetech' && moduleId === 'pitch' && !cloud &&
      new URLSearchParams(location.search).get('mode') === 'cloud') {
    const { groupGateUrl } = await import('../spacetech/group-header.js');
    location.replace(groupGateUrl('pitch', language).href);
    return;
  }

  // Cloud entry must never silently fall back to an unscoped local draft.
  if (program !== 'spacetech' && !cloud && new URLSearchParams(location.search).get('mode') === 'cloud') {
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

  let mounted;
  async function prepareNavigation(){
    const flushed=await mounted?.flush?.();
    await cloud?.flushPending?.();
    if(flushed===false&&cloud?.canLeave?.()===false){
      alert(language==='ar'?'تعذّر حفظ التغييرات. ابقوا في هذه النافذة وحاولوا مجدداً.':'לא ניתן לשמור את השינויים. יש להישאר בחלון ולנסות שוב.');
      return false;
    }
    return true;
  }
  const ctx = {
    program,
    profile,
    language,
    content,
    cloud,
    drafts: null,
    async navigate(id) {
      const enabled = enabledModules(profile);
      if (!enabled.includes(id)) return;
      if(!await prepareNavigation())return;
      const url = new URL(moduleUrl(program, id), location.origin);
      if (language === 'ar') url.searchParams.set('lang', 'ar');
      if (cloud) url.searchParams.set('mode', 'cloud');
      if(binding?.fromStaff)url.searchParams.set('actor','staff');
      location.href = url.pathname + url.search;
    },
  };

  let moduleMounted=false;
  const recoveryNotices=[];
  window.addEventListener('poster:recovery-conflict',event=>{
    if (event.detail?.program !== program || event.detail?.moduleId !== moduleId) return;
    const banner=document.createElement('div');
    banner.setAttribute('role','alert');
    const note=document.createElement('p');
    note.textContent=language==='ar'?'توجد مسودة محلية لم تُحفظ، لكن المحتوى على الخادم تغيّر.':'קיימת טיוטה מקומית שלא נשמרה, אך התוכן בשרת השתנה.';
    const restore=document.createElement('button');
    restore.textContent=language==='ar'?'استعادة المسودة المحلية':'שחזור הטיוטה המקומית';
    restore.onclick=async()=>{
      if(!confirm(language==='ar'?'ستحل المسودة المحلية محل المحتوى الحالي. هل تريدون المتابعة؟':'הטיוטה המקומית תחליף את התוכן הנוכחי. להמשיך?'))return;
      restore.disabled=true;
      try{await event.detail.restore();location.reload();}
      catch{restore.disabled=false;note.textContent=language==='ar'?'تعذّر الحفظ. المسودة محفوظة محليًا.':'השמירה נכשלה. הטיוטה נשמרה מקומית.';}
    };
    banner.append(note,restore);
    if(moduleMounted)main.prepend(banner);else recoveryNotices.push(banner);
  });
  mounted = await impl.mount(main, ctx);
  moduleMounted=true;
  for(const banner of recoveryNotices)main.prepend(banner);
  if(cloud){
    const shellHeader=shellRoot.querySelector('.module-shell-header');
    shellHeader?.addEventListener('click',async event=>{
      const anchor=event.target.closest('a');
      const toggle=event.target.closest('button');
      if(!anchor&&!toggle)return;
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();event.stopImmediatePropagation();
      const next=new URL(anchor?.href||location.href,location.origin);
      if(!anchor)next.searchParams.set('lang',language==='ar'?'he':'ar');
      if(await prepareNavigation())location.assign(next.href);
    },true);
  }
  if (cloud && binding) {
    let lifecycle;
    const startLifecycle=()=>{
    lifecycle?.stop();
    lifecycle=startBoundSession({
      scope:binding.access.bearer?staffSessionScope(binding.access.bearer):`${program}:${cloud.posterId}`,
      getLanguage:()=>document.documentElement.lang==='ar'?'ar':'he',
      request:action=>cloud.sessionRequest(action),
      beforeLock:async()=>{
        const flushed=await mounted?.flush?.();
        await cloud.flushPending();
        return flushed!==false;
      },
      onLock:async({reason})=>{
        saveResumeContext(program,{posterId:cloud.posterId,moduleId,language,readOnly:binding.readOnly,actor:binding.fromStaff?'staff':'student'});
        const ending=cloud.sessionRequest('session_end').catch(()=>{});
        clearGroupSession(program);clearStaffModuleContext(program);
        if(binding.fromStaff)clearStaffSession({requireReauth:true});
        await Promise.race([ending,new Promise(resolve=>setTimeout(resolve,1500))]);
        if(reason!=='exit'&&cloud.canLeave?.()===false){
          await cloud.retainLockedWork(startLifecycle,()=>language);return;
        }
        const url=new URL(moduleUrl(program,binding.fromStaff?'poster':'hub'),location.origin);
        url.search=new URLSearchParams(binding.fromStaff?{view:'management',lang:language}:{mode:'cloud',open:moduleId,lang:language});
        location.replace(url.href);
      },
    });
    };
    startLifecycle();
    window.addEventListener('pagehide',()=>lifecycle.stop(),{once:true});
  }
  if (studentGroup && ((program === 'spacetech' && moduleId === 'pitch') || (program !== 'spacetech' && profile.studentWorkspace?.sharedGroupCode))) {
    const { mountGroupHeader } = await import('../spacetech/group-header.js');
    shellRoot.querySelector('.module-shell-header')?.remove();
    mountGroupHeader({ before: main, active: moduleId, language, flush: mounted?.flush,program,brandName:profile.brand.title.split('|')[0].trim(),modules:profile.studentWorkspace?.modules?.filter(id=>profile.modules?.[id]) });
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
  status.textContent = 'לא הצלחנו לטעון את המודול.';
});
