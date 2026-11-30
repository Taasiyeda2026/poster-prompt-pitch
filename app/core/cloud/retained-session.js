import { dashboardLogin } from './dashboard-login.js';
import { saveGroupSession,saveStaffModuleContext } from './group-session.js';

// If both the cloud and encrypted browser storage fail, navigation would lose
// the only remaining copy. Keep it in the locked page and use the existing
// Supabase/RPC authentication before showing it again.
export function retainLockedSession({program,posterId,access,request,getLanguage,onResume}) {
  return new Promise(resolve=>{
    const ar=getLanguage?.()==='ar',dialog=document.createElement('dialog');
    dialog.setAttribute('aria-modal','true');
    dialog.style.cssText='max-width:34rem;width:90%;border:0;border-radius:12px;padding:24px;direction:rtl';
    const style=document.createElement('style');
    style.textContent='dialog[data-retained-work]::backdrop{background:#f3f5f7}';
    dialog.dataset.retainedWork='true';
    const title=document.createElement('h2');
    title.textContent=ar?'أُغلقت الجلسة':'החיבור ננעל';
    const description=document.createElement('p');
    description.textContent=ar?'تعذّر حفظ آخر التغييرات. أُبقيت في هذه النافذة المقفلة. لا تغلقوها؛ سجّلوا الدخول لاستئناف العمل.':'לא ניתן לשמור את השינויים האחרונים. הם נשמרים בחלון הנעול הזה. אין לסגור אותו; יש להזדהות כדי להמשיך.';
    const form=document.createElement('form'),status=document.createElement('p');
    status.setAttribute('role','status');
    let code;
    if(!access.bearer){
      const label=document.createElement('label');
      label.textContent=ar?'رمز المجموعة الأصلية':'קוד הקבוצה המקורית';
      code=document.createElement('input');code.inputMode='numeric';
      code.type='password';code.pattern='[1-9][0-9]{5}';code.required=true;
      code.maxLength=6;code.autocomplete='off';label.append(code);form.append(label);
    }
    const submit=document.createElement('button');
    submit.type='submit';submit.textContent=ar?'تسجيل الدخول':'הזדהות מחדש';
    form.append(submit,status);dialog.append(title,description,form);
    document.head.append(style);document.body.append(dialog);
    dialog.addEventListener('cancel',event=>event.preventDefault());
    form.addEventListener('submit',async event=>{
      event.preventDefault();submit.disabled=true;status.textContent='';
      try{
        let next;
        if(access.bearer)next={...access,bearer:await dashboardLogin({forceReauth:true})};
        else next={program,session:Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')};
        const result=await request(access.bearer?'load':'resume',access.bearer?{id:posterId}:{code:code.value},next);
        if(result.id!==posterId||result.archived){
          await request('session_end',{id:result.id},next).catch(()=>{});
          throw Error('denied');
        }
        Object.assign(access,next);
        if(next.bearer)saveStaffModuleContext({program,posterId,bearer:next.bearer});
        else saveGroupSession({program,posterId,session:next.session,title:result.title||''});
        if(code)code.value='';
        await onResume();
        dialog.close();dialog.remove();style.remove();resolve(true);
      }catch{
        if(code)code.value='';
        status.textContent=ar?'تعذّر التحقق من صلاحية الدخول للمجموعة الأصلية. حاولوا مجدداً.':'לא ניתן לאמת הרשאה לקבוצה המקורית. נסו שוב.';
      }finally{submit.disabled=false;}
    });
    dialog.showModal();
  });
}
