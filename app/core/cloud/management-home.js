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
    G('management-note').textContent=L('ניהול קורסים נוספים ייפתח לאחר השלמת החיבור המאובטח שלהם.','ستتاح إدارة البرامج الأخرى بعد استكمال ربطها الآمن.');
    if(data) render();
  }
  function render(){
    courses.replaceChildren();
    const allowed=data.admin===true||data.activities.length>0;
    status.textContent=allowed?String(data.name||''):L('אין פעילויות משויכות בקורסים הזמינים לניהול.','لا توجد أنشطة مرتبطة بك في البرامج المتاحة للإدارة.');
    if(!allowed)return;
    const b=document.createElement('button');b.type='button';b.className='program-card';b.dataset.program='spacetech';
    const icon=document.createElement('span');icon.className='icon';icon.innerHTML=icons.spacetech;
    const label=document.createElement('span');label.className='label';label.textContent=L('טכנולוגיות החלל','تكنولوجيا الفضاء');
    const count=document.createElement('span');count.textContent=data.activities.length+' '+L('פעילויות','أنشطة');
    b.append(icon,label,count);
    b.addEventListener('click',()=>{try{children.add(openManagement('spacetech',getLanguage(),token));}catch{status.textContent=L('יש לאפשר חלונות קופצים ולנסות שוב.','يرجى السماح بالنوافذ المنبثقة والمحاولة مجددًا.');}});
    courses.append(b);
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
      token=next;data=scoped;student.hidden=true;panel.hidden=false;render();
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
