import {dashboardLogin} from '../../spacetech/poster-dashboard-login.js';
import {posterRequest, verifyPosterStaff} from '../../spacetech/poster-cloud.js';
import {openManagement} from './management-handoff.js';

export function mountManagementHome({icons,getLanguage}){
  const G=id=>document.getElementById(id);
  const toggle=G('management-toggle'),panel=G('management-panel'),student=G('student-panel'),status=G('management-status'),courses=G('management-courses');
  const L=(he,ar)=>getLanguage()==='ar'?ar:he;
  let token=null, data=null, pending=false, generation=0;
  const children=new Set();
  function translate(){
    toggle.textContent=L('ניהול','الإدارة');
    G('management-heading').textContent=L('ניהול הפוסטרים שלי','إدارة ملصقاتي');
    G('management-back').textContent=L('חזרה לקורסים','العودة إلى البرامج');
    G('management-exit').textContent=L('יציאה','خروج');
    if(data) render();
  }
  async function centralScope(bearer,program) {
    const response = await fetch('programs/registry.json', {cache:'no-store'});
    if (!response.ok) throw Error('network');
    const registry = await response.json();
    if (registry[program]?.centralCloudEnabled !== true) return null;
    const runtimeResponse = await fetch('cloud-runtime.json', {cache:'no-store'});
    if (!runtimeResponse.ok) throw Error('network');
    const runtime = await runtimeResponse.json();
    const project = new URL(runtime.url);
    if (project.protocol !== 'https:' && !(project.protocol === 'http:' && ['localhost','127.0.0.1'].includes(project.hostname))) throw Error('denied');
    const result = await fetch(new URL('/rest/v1/rpc/central_poster', project), {
      method:'POST', cache:'no-store', signal:AbortSignal.timeout(20000),
      headers:{apikey:runtime.publishableKey, Authorization:'Bearer '+bearer,'Content-Type':'application/json'},
      body:JSON.stringify({p_action:'manage',p:{program}})
    });
    if (!result.ok) throw Error('network');
    const scoped = await result.json();
    if (scoped?.error || !Array.isArray(scoped?.activities)) throw Error('denied');
    return {...scoped,program};
  }
  function render(){
    courses.replaceChildren();
    const allowed=data.scopes.filter(scope=>scope.admin===true||scope.activities.length>0);
    status.textContent=allowed.length?String(data.scopes[0]?.name||''):L('אין פעילויות משויכות בקורסים הזמינים לניהול.','لا توجد أنشطة مرتبطة بك في البرامج المتاحة للإدارة.');
    if(data.unavailable?.length) status.textContent += L(' · חלק מהקורסים אינם זמינים כרגע.',' · بعض البرامج غير متاحة الآن.');
    for(const scope of allowed){
      const program=scope.program;
      const b=document.createElement('button');b.type='button';b.className='program-card';b.dataset.program=program;
      const icon=document.createElement('span');icon.className='icon';icon.innerHTML=icons[program];
      const label=document.createElement('span');label.className='label';label.textContent=program==='premium'?L('פרימיום','ريادة الأعمال – بريميوم'):program==='rokhim-olam'?L('רוקחים עולם','صيادلة المستقبل'):program==='biomimicry-elementary'?L('ביומימיקרי יסודי','المحاكاة الحيوية (ابتدائي)'):program==='biomimicry-middle'?L('ביומימיקרי חטיבה','المحاكاة الحيوية (إعدادي)'):L('טכנולוגיות החלל','تكنولوجيا الفضاء');
      const count=document.createElement('span');count.textContent=scope.activities.length+' '+L('פעילויות','أنشطة');
      b.append(icon,label,count);
      b.addEventListener('click',()=>{try{children.add(openManagement(program,getLanguage(),token));}catch{status.textContent=L('יש לאפשר חלונות קופצים ולנסות שוב.','يرجى السماح بالنوافذ المنبثقة والمحاولة مجددًا.');}});
      courses.append(b);
    }
  }
  function leave(closeChildren=false){
    generation++;token=null;data=null;courses.replaceChildren();status.textContent='';panel.hidden=true;student.hidden=false;toggle.disabled=false;pending=false;
    if(closeChildren){for(const child of children){try{child.close();}catch{}}}children.clear();
  }
  toggle.addEventListener('click',async()=>{
    if(pending)return;
    if(token&&data){student.hidden=true;panel.hidden=false;render();return;}
    pending=true;toggle.disabled=true;const current=++generation;
    try{
      const next=await dashboardLogin();
      await verifyPosterStaff(next);
      const scoped=await posterRequest('manage',{}, {bearer:next});
      if(!Array.isArray(scoped?.activities))throw Error('denied');
      if(current!==generation)return;
      const other=await Promise.allSettled(['premium','rokhim-olam','biomimicry-elementary','biomimicry-middle'].map(program=>centralScope(next,program)));
      if(current!==generation)return;
      token=next;data={scopes:[{...scoped,program:'spacetech'},...other.filter(x=>x.status==='fulfilled'&&x.value).map(x=>x.value)],unavailable:other.filter(x=>x.status==='rejected')};student.hidden=true;panel.hidden=false;render();
    }catch{if(current!==generation)return;student.hidden=true;panel.hidden=false;status.textContent=L('לא ניתן להשלים את ההתחברות. יש לנסות שוב או לאפשר חלון קופץ.','تعذّر تسجيل الدخول. حاول مجددًا أو اسمح بالنوافذ المنبثقة.');}
    finally{if(current===generation){pending=false;toggle.disabled=false;}}
  });
  G('management-back').addEventListener('click',()=>{panel.hidden=true;student.hidden=false;});
  G('management-exit').addEventListener('click',()=>leave(true));
  let idle;const touch=()=>{clearTimeout(idle);idle=setTimeout(leave,15*60*1000);};
  for(const type of ['pointerdown','keydown'])window.addEventListener(type,touch,{passive:true});
  window.addEventListener('pagehide',()=>leave());
  document.querySelectorAll('[data-lang]').forEach(b=>b.addEventListener('click',translate));
  translate();
}
