import { canPrintProfessional } from './poster-print.js';
import {downloadProfessionalPoster} from './direct-poster-pdf.js';
import { mountManagementOverview } from './management-overview.js';
import {mountSharedLogoPanel} from './shared-logo-panel.js';
import {dashboardLogin} from '../../spacetech/poster-dashboard-login.js';
import {posterRequest, verifyPosterStaff, schoolLogoRequest} from '../../spacetech/poster-cloud.js';
import {openManagement} from './management-handoff.js';
import {mountActivityArchive} from './activity-archive.js?v=3';
import {filterActiveSeasonActivities} from './active-season.js';

export function mountManagementHome({icons,getLanguage,loadRegistry,getProgramName}){
  const G=id=>document.getElementById(id);
  const toggle=G('management-toggle'),panel=G('management-panel'),student=G('student-panel'),status=G('management-status'),courses=G('management-courses');
  const archiveToggle=G('activity-archive-toggle');
  const logoToggle=G('management-logo-toggle'), logoPanel=G('management-logos');
  const L=(he,ar)=>getLanguage()==='ar'?ar:he;
  let token=null, data=null, pending=false, refreshing=false, generation=0;
  const children=new Set();
  const overview=G('management-overview');
  function openCourse(program, poster = null) {
    try { children.add(openManagement(program,getLanguage(),token,window,null,poster)); }
    catch { status.textContent=L('יש לאפשר חלונות קופצים ולנסות שוב.','يرجى السماح بالنوافذ المنبثقة والمحاولة مجددًا.'); }
  }
  const print = (button, item) => downloadProfessionalPoster(button, token, {...item, language: getLanguage()}, L);
  const renderOverview=mountManagementOverview(overview,{label:L,onOpen:openCourse,onRefresh:refreshManagement,allowProfessionalPrint:()=>data?.professionalPrint===true,onPrint:print});
  let refreshedAt=0, refreshNeeded=false;
  const archive=mountActivityArchive({
    container:G('management-archive'),
    getBearer:()=>token,
    getLanguage,
    canPrint:()=>data?.professionalPrint===true,
    onPrint:print,
    onOpen:(context,mode)=>{
      try{children.add(openManagement(context.program,getLanguage(),token,window,{...context,mode}));}
      catch{status.textContent=L('לא ניתן לפתוח את הפוסטר מהארכיון.','تعذّر فتح الملصق من الأرشيف.');}
    },
  });
  function translate(){
    toggle.textContent=L('ניהול','الإدارة');
    G('management-heading').textContent=L('ניהול הפוסטרים שלי','إدارة ملصقاتي');
    G('management-back').textContent=L('חזרה לקורסים','العودة إلى البرامج');
    G('management-exit').textContent=L('יציאה','خروج');
    archiveToggle.textContent=archive.section.hidden
      ?L('ארכיון שנמחקו','أرشيف المحذوف')
      :L('חזרה לקורסים','العودة إلى البرامج');
    archive.refreshLabels();
    logoToggle.textContent=L('לוגואים','الشعارات');
    if(data) render();
  }
  async function centralConfiguration() {
    const [registry, runtimeResponse] = await Promise.all([
      loadRegistry(), fetch('cloud-runtime.json', {cache:'no-store'}),
    ]);
    if (!runtimeResponse.ok) throw Error('network');
    const runtime = await runtimeResponse.json();
    const project = new URL(runtime.url);
    if (project.protocol !== 'https:' && !(project.protocol === 'http:' && ['localhost','127.0.0.1'].includes(project.hostname))) throw Error('denied');
    return {registry, runtime, project};
  }
  async function centralScope(bearer, program, configuration) {
    const {registry, runtime, project} = await configuration;
    if (registry[program]?.centralCloudEnabled !== true) return null;
    const result = await fetch(new URL('/rest/v1/rpc/central_poster', project), {
      method:'POST', cache:'no-store', signal:AbortSignal.timeout(20000),
      headers:{apikey:runtime.publishableKey, Authorization:'Bearer '+bearer,'Content-Type':'application/json'},
      body:JSON.stringify({p_action:'manage',p:{program}})
    });
    if (!result.ok) throw Error('network');
    const scoped = await result.json();
    if (scoped?.error || !Array.isArray(scoped?.activities)) throw Error('denied');
    return {...scoped, program, activities: filterActiveSeasonActivities(scoped.activities)};
  }
  function render(){
    courses.replaceChildren();
    const allowed=data.scopes.filter(scope=>scope.admin===true||scope.activities.length>0);
    const administrator = data.scopes.some(scope => scope.admin === true);
    G('management-heading').textContent = administrator
      ? L('ניהול פוסטרים', 'إدارة الملصقات')
      : L('ניהול הפוסטרים שלי', 'إدارة ملصقاتي');
    status.textContent=allowed.length?String(data.scopes[0]?.name||''):L('אין פעילויות משויכות בקורסים הזמינים לניהול.','لا توجد أنشطة مرتبطة بك في البرامج المتاحة للإدارة.');
    if(data.unavailable?.length) status.textContent += L(' · חלק מהקורסים אינם זמינים כרגע.',' · بعض البرامج غير متاحة الآن.');
    archiveToggle.hidden=!administrator;
    for(const scope of allowed){
      const program=scope.program;
      const b=document.createElement('button');b.type='button';b.className='program-card';b.dataset.program=program;
      const icon=document.createElement('span');icon.className='icon';icon.innerHTML=icons[program];
      const label=document.createElement('span');label.className='label';label.textContent=getProgramName(program,data.registry);
      const count=document.createElement('span');
      const posters = scope.activities.reduce((total, activity) =>
        total + (activity.posters ?? []).filter(poster => !poster.deleted).length, 0);
      count.textContent = scope.activities.length + ' ' + L('פעילויות','أنشطة')
        + ' · ' + posters + ' ' + L('פוסטרים','ملصقات');
      b.append(icon,label,count);
      b.addEventListener('click',()=>openCourse(program));
      courses.append(b);
    }
    logoToggle.hidden=!data.logoSchools;
    courses.hidden=overview.hidden=!archive.section.hidden || !logoPanel.hidden;
    renderOverview(allowed,data.registry,getProgramName);
  }
  async function loadScopes(bearer){
    const configuration = await centralConfiguration();
    const programs = Object.entries(configuration.registry)
      .filter(([,entry]) => entry.centralCloudEnabled === true || entry.managementBackend === 'legacy');
    const results = await Promise.allSettled(programs.map(async ([program,entry]) => {
      if (entry.managementBackend !== 'legacy') return centralScope(bearer,program,configuration);
      const scoped = await posterRequest('manage', {}, {bearer});
      if (!Array.isArray(scoped?.activities)) throw Error('denied');
      return {...scoped, program, activities:filterActiveSeasonActivities(scoped.activities)};
    }));
    const scopes = results.filter(result => result.status === 'fulfilled' && result.value).map(result => result.value);
    if (!scopes.length) throw Error('network');
    return {scopes, registry:configuration.registry, unavailable:results.filter(result => result.status === 'rejected')};
  }
  async function loadManagement(bearer) {
    const [posters, logos] = await Promise.allSettled([
      verifyPosterStaff(bearer).then(async role => ({...await loadScopes(bearer), professionalPrint:canPrintProfessional(role)})),
      schoolLogoRequest('list', {}, {bearer}, true, 'all', 5000),
    ]);
    const logoSchools = logos.status === 'fulfilled' && Array.isArray(logos.value?.schools) ? logos.value.schools : null;
    if (posters.status !== 'fulfilled' && !logoSchools) throw Error('denied');
    return {...(posters.value ?? {scopes:[],unavailable:[]}),logoSchools};
  }
  async function refreshManagement(force=true){
    if(!token||refreshing||pending||panel.hidden||(!force&&!refreshNeeded&&Date.now()-refreshedAt<15000))return;
    refreshing=true;
    refreshNeeded=false;
    const current=token;
    try{
      const fresh=await loadManagement(current);
      if(current!==token)return;
      data=fresh;refreshedAt=Date.now();render();
      if(!archive.section.hidden)await archive.refresh();
    }catch{
      status.textContent=L('לא ניתן לרענן את רשימת הפעילויות כרגע.','تعذّر تحديث قائمة الأنشطة حاليًا.');
    }finally{refreshing=false;}
  }
  function leave(closeChildren=false){
    generation++;token=null;data=null;courses.replaceChildren();overview.replaceChildren();courses.hidden=overview.hidden=false;archive.hide();logoPanel.hidden=true;logoPanel.replaceChildren();status.textContent='';panel.hidden=true;student.hidden=false;toggle.disabled=false;pending=false;
    if(closeChildren){for(const child of children){try{child.close();}catch{}}}children.clear();
  }
  toggle.addEventListener('click',async()=>{
    if(pending)return;
    if(token&&data){student.hidden=true;panel.hidden=false;await refreshManagement();return;}
    pending=true;toggle.disabled=true;const current=++generation;
    try{
      const next=await dashboardLogin();
      const fresh=await loadManagement(next);
      if(current!==generation)return;
      token=next;data=fresh;refreshedAt=Date.now();student.hidden=true;panel.hidden=false;render();
    }catch{if(current!==generation)return;student.hidden=true;panel.hidden=false;status.textContent=L('לא ניתן להשלים את ההתחברות. יש לנסות שוב או לאפשר חלון קופץ.','تعذّر تسجيل الدخول. حاول مجددًا أو اسمح بالنوافذ المنبثقة.');}
    finally{if(current===generation){pending=false;toggle.disabled=false;}}
  });
  logoToggle.addEventListener('click', () => {
    if (!data?.logoSchools || !token) return;
    if (!logoPanel.hidden) {
      logoPanel.hidden = true;
      logoPanel.replaceChildren();
      courses.hidden = overview.hidden = false;
      return;
    }
    archive.hide();
    courses.hidden = overview.hidden = true;
    logoPanel.hidden = false;
    mountSharedLogoPanel(logoPanel, data.logoSchools, {bearer:token}, getLanguage);
  });
  archiveToggle.addEventListener('click',async()=>{
    logoPanel.hidden=true;logoPanel.replaceChildren();
    if(!archive.section.hidden){archive.hide();courses.hidden=overview.hidden=false;archiveToggle.textContent=L('ארכיון שנמחקו','أرشيف المحذوف');return;}
    courses.hidden=overview.hidden=true;archiveToggle.textContent=L('חזרה לקורסים','العودة إلى البرامج');await archive.show();
  });
  G('management-back').addEventListener('click',()=>{panel.hidden=true;student.hidden=false;});
  G('management-exit').addEventListener('click',()=>leave(true));
  window.addEventListener('message',event=>{
    if(event.origin===location.origin && children.has(event.source) && event.data?.type==='poster-management:changed') refreshNeeded=true;
  });
  window.addEventListener('focus',()=>{void refreshManagement(false);});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshManagement(false);});
  let idle;const touch=()=>{clearTimeout(idle);idle=setTimeout(leave,15*60*1000);};
  for(const type of ['pointerdown','keydown'])window.addEventListener(type,touch,{passive:true});
  window.addEventListener('pagehide',()=>leave());
  document.querySelectorAll('[data-lang]').forEach(b=>b.addEventListener('click',translate));
  translate();
  if (new URLSearchParams(location.search).get('view') === 'management') toggle.focus();
}
