(()=> {
'use strict';
const root=document.getElementById('research-sheet'), content=document.getElementById('research-content'), toggle=document.getElementById('research-toggle');
let answers={}, readonly=true, enabled=false, shown=false, panelWasOpen=false;
const openStages=new Set();
const lessons=[
 {number:5,stages:[1,2],he:'חקר הבעיה והצורך',ar:'بحث المشكلة والحاجة'},
 {number:6,stages:[3],he:'סדנת יצירתיות',ar:'ورشة الإبداع'},
 {number:7,stages:[4,5],he:'אפיון ותכנון הפתרון',ar:'توصيف الحل وتخطيطه'},
 {number:8,stages:[6],he:'הדמיית AI ופוסטר חקר',ar:'تصوّر بالذكاء الاصطناعي وملصق البحث'}
];
const requestedLesson=()=>{const number=Number(new URLSearchParams(location.search).get('lesson'));return lessons.some(item=>item.number===number)?number:5;};
let activeLesson=requestedLesson();
const productTypes=[
 ['physical','מוצר פיזי','منتج مادي','▣'],
 ['smart','מוצר חכם','منتج ذكي','⚙'],
 ['app','אפליקציה','تطبيق','▯'],
 ['web','אתר אינטרנט','موقع إلكتروني','▤'],
 ['digital','מערכת דיגיטלית','نظام رقمي','▦']
];
function selectLesson(number){
 activeLesson=number;
 const url=new URL(location.href);url.searchParams.set('lesson',String(number));history.replaceState(history.state,'',url);
 const lesson=lessons.find(item=>item.number===number);
 openStages.clear();
 lesson.stages.forEach(index=>openStages.add(index));
 if(shown)render();
}
const answer=(key)=>typeof answers[key]==='string'?answers[key].trim():'';
const joined=(...keys)=>keys.map(answer).filter(Boolean).join(' – ');
function audience(){
 const options=window.researchSource[ar()?'ar':'he'].split('\n').find(line=>line.startsWith('2|'))?.split('|')[2]?.slice(1).split(';')??[];
 const selected=Array.isArray(answers['q2-0'])?answers['q2-0']:[];
 return [...selected.map(index=>index===options.length-1?answer('q2-0-other')||options[index]:options[index]).filter(Boolean),answer('q5-0')].filter(Boolean).join(' – ');
}
function transferAnswers(){
 if(readonly||!enabled)return;
 const candidates={
 'poster-project':answer('q23-0'),
 'solution-type':productTypes.some(([id])=>id===answers.__productType)?answers.__productType:'',
 problem:answer('q1-0'),
 target:audience()||joined('q4-0','q5-0'),
 research1:answer('q13-0'),
 research2:joined('q15-0','q15-1'),
 findings1:answer('q16-0'),findings2:answer('q16-1'),findings3:answer('q16-2'),
 question:joined('q20-0','q21-0'),
 requirements1:answer('q7-1'),requirements2:answer('q7-2'),requirements3:answer('q7-3'),
 'short-desc':joined('q20-0','q24-0'),
 solution:joined('q25-1','q25-2','q25-3')||answer('q24-0'),
 use1:answer('q29-1'),use2:answer('q29-2'),use3:answer('q29-3'),
 feedback:answer('q31-0'),
 improvement:joined('q35-1','q35-2'),
 value:joined('q36-1','q36-2'),
 slogan:answer('q37-0')
 };
 const prior=answers.__posterImported;
 const imported=prior&&typeof prior==='object'&&!Array.isArray(prior)?{...prior}:{};
 let count=0,skipped=0;
 for(const [id,value] of Object.entries(candidates)){
  const el=document.getElementById(id);
  if(!el||!value)continue;
  if(Object.hasOwn(imported,id)?el.value!==imported[id]:Boolean(el.value.trim()))continue;
  const limit=Number(el.dataset.max||el.getAttribute('maxlength')||0);
  if(limit&&value.length>limit){skipped++;continue;}
  if(el.value===value)continue;
  el.value=value; imported[id]=value; count++;
  el.dispatchEvent(new Event('input',{bubbles:true}));
 }
 if(count){answers.__posterImported=imported;window.posterEditor?.refreshResearchImport?.();changed();}
 return {count,skipped};
}
async function finishToPoster(){
 if(!readonly){
  transferAnswers();
  if(!await window.posterEditor.flush().catch(()=>false)){
   alert(tr('השמירה נכשלה – נסו שוב','تعذّر الحفظ، حاولوا مجددًا'));return;
  }
 }
 hide();
}
const ar=()=>new URLSearchParams(location.search).get('lang')==='ar';
const tr=(he,arabic)=>ar()?arabic:he;
function node(tag,text,parent){const e=document.createElement(tag);if(text)e.textContent=text;if(parent)parent.append(e);return e;}
function changed(){window.posterEditor?.markChanged();updateProgress();}
function updateProgress(){
 for(const lesson of lessons){
  const questions=[...content.querySelectorAll('.research-question')].filter(q=>lesson.stages.includes(Number(q.closest('.research-stage-body')?.id.split('-').at(-1))));
  const answered=questions.filter(q=>[...q.querySelectorAll('textarea,input')].some(el=>el.tagName==='TEXTAREA'?el.value.trim():el.checked)).length;
  const label=content.querySelector('[data-lesson-progress="'+lesson.number+'"]');
  if(label)label.textContent=tr('נענו ','تمت الإجابة عن ')+answered+'/'+questions.length;
 }
}
function productBrief(parent){
 const section=node('section','',parent);section.className='research-product-brief';
 node('h2',tr('בסיס האפיון שלנו','أساس توصيف منتجنا'),section);
 const grid=node('div','',section);grid.className='research-product-context';
 for(const [he,arabic,value] of [
  ['הבעיה','المشكلة',answer('q1-0')],
  ['הצורך','الحاجة',answer('q5-0')],
  ['השראה מהחלל','إلهام من الفضاء',joined('q8-0','q13-0')],
  ['הרעיון שנבחר','الفكرة المختارة',answer('q20-0')]
 ]){
  const card=node('div','',grid);node('strong',tr(he,arabic),card);
  node('p',value||tr('עדיין לא מולא','لم يُملأ بعد'),card);
 }
 const requirements=node('div','',section);requirements.className='research-product-requirements';
 node('strong',tr('שלוש הדרישות שהגדרנו','المتطلبات الثلاثة التي حدّدناها'),requirements);
 const list=node('ol','',requirements);
 for(let index=1;index<=3;index++)node('li',answer('q7-'+index)||tr('עדיין לא מולא','لم يُملأ بعد'),list);
 const type=node('fieldset','',section);type.className='research-product-types';
 node('legend',tr('סוג הפתרון','نوع الحل'),type);
 const existing=document.getElementById('solution-type')?.value;
 const selected=Object.hasOwn(answers,'__productType')?answers.__productType:existing;
 for(const [id,he,arabic,icon] of productTypes){
  const label=node('label','',type),input=node('input','',label);input.type='radio';input.name='research-product-type';input.value=id;input.checked=selected===id;input.disabled=readonly;
  const glyph=node('span',icon,label);glyph.className='research-type-icon';glyph.setAttribute('aria-hidden','true');
  node('span',tr(he,arabic),label);
  input.addEventListener('change',()=>{if(!readonly){answers.__productType=id;changed();}});
 }
}
function field(parent,key,label,initial=''){
 const wrap=node('label','',parent);wrap.className='research-field';node('span',label,wrap);
 const input=node('textarea','',wrap);input.rows=1;input.value=typeof answers[key]==='string'?answers[key]:initial;input.readOnly=readonly;
 const printable=node('div',input.value,wrap);printable.className='research-print-value';
 const resize=()=>{input.style.height='auto';input.style.height=Math.min(180,Math.max(36,input.scrollHeight+2))+'px';};
 input.addEventListener('input',()=>{if(readonly)return;answers[key]=input.value;printable.textContent=input.value;resize();changed();});
 requestAnimationFrame(resize);
}
function choices(parent,key,part){
 const multi=part[0]==='#', labels=part.slice(1).split(';'), box=node('div','',parent);box.className='research-options';
 labels.forEach((label,i)=>{
  const wrap=node('label','',box), input=node('input','',wrap);input.type=multi?'checkbox':'radio';input.name=key;input.value=String(i);input.disabled=readonly;input.checked=multi?(Array.isArray(answers[key])&&answers[key].includes(i)):answers[key]===i;
  node('span',label,wrap);
  input.addEventListener('change',()=>{if(readonly)return;if(multi){const set=new Set(Array.isArray(answers[key])?answers[key]:[]);input.checked?set.add(i):set.delete(i);answers[key]=[...set];}else answers[key]=i;changed();});
 });
 if(multi)field(parent,key+'-other',labels.at(-1)+':');
}
function render(){
 if(!enabled)return;
 content.replaceChildren();root.lang=ar()?'ar':'he';root.dir='rtl';
 const lines=window.researchSource[ar()?'ar':'he'].split('\n');

 lines.shift();
 node('h1',tr('מרחב החקר והפיתוח · SpaceTech','مساحة البحث والتطوير · SpaceTech'),content);
 const lessonNav=node('nav','',content);lessonNav.className='research-lesson-nav';lessonNav.setAttribute('aria-label',tr('מפגשי החקר','لقاءات البحث'));
 for(const lesson of lessons){
  const button=node('button','',lessonNav);button.type='button';
  node('span',lesson.number+' · '+tr(lesson.he,lesson.ar),button);
  node('small','',button).dataset.lessonProgress=lesson.number;
  button.setAttribute('aria-pressed',String(lesson.number===activeLesson));
  button.onclick=()=>selectLesson(lesson.number);
 }
 if(activeLesson===5){
  const articles=node('a',tr('למאגר הכתבות','إلى مجموعة المقالات'),content);articles.className='research-articles-link';
  articles.href='https://taasiyeda2026.github.io/spin-off/challenge/'+(ar()?'ar/':'')+'challenges.html';
  articles.target='_blank';articles.rel='noopener noreferrer';
 }
 const current=lessons.find(lesson=>lesson.number===activeLesson);
 const info=node('div','',content);info.className='research-identity';
 lines.shift().split('|').forEach((label,i)=>field(info,'identity-'+i,label,i===0?'':document.getElementById(['','poster-students','poster-school','poster-class'][i])?.value??''));
 if(activeLesson===7)productBrief(content);
 let section, stageIndex=0;
 for(const line of lines){
  const parts=line.split('|'), first=parts.shift();
  if(first[0]==='@'){
   const stage=node('section','',content);stage.className='research-stage';
   const index=++stageIndex, heading=node('h2','',stage), button=node('button','',heading);
   stage.classList.toggle('research-other-lesson',!current.stages.includes(index));
   button.type='button';button.className='research-stage-toggle';
   node('span',first.slice(1),button);const arrow=node('span','⌄',button);arrow.className='research-stage-arrow';arrow.setAttribute('aria-hidden','true');
   section=node('div','',stage);section.className='research-stage-body';section.id='research-stage-body-'+index;
   button.setAttribute('aria-controls',section.id);
   const sync=()=>{const expanded=openStages.has(index);button.setAttribute('aria-expanded',String(expanded));stage.classList.toggle('is-expanded',expanded);if(expanded)section.querySelectorAll('textarea').forEach(input=>{input.style.height='auto';input.style.height=Math.min(180,Math.max(36,input.scrollHeight+2))+'px';});};
   button.onclick=()=>{openStages.has(index)?openStages.delete(index):openStages.add(index);sync();};sync();
   if(parts[0])node('p',parts[0],section);continue;
  }
  const question=node('article','',section);question.className='research-question';
  question.dataset.question=first;
  node('h3',first+'. '+parts.shift(),question);
  if(stageIndex===4&&['25','26','27','29'].includes(first))question.classList.add('research-planning-grid');
  parts.forEach((part,i)=>{const key='q'+first+'-'+i;if(part[0]==='!')node('p',part.slice(1),question);else if(part[0]==='#'||part[0]==='%')choices(question,key,part);else field(question,key,part);});
 }
 updateProgress();
 const bottom=node('div','',content);bottom.className='research-actions research-actions-bottom';
 if(activeLesson===7&&!readonly){
  const next=node('button',tr('שמירה ומעבר למפגש 8','حفظ والانتقال إلى اللقاء ٨'),bottom);next.type='button';
  next.onclick=async()=>{next.disabled=true;try{transferAnswers();if(await window.posterEditor.flush())selectLesson(8);else alert(tr('השמירה נכשלה – נסו שוב','تعذّر الحفظ، حاولوا مجددًا'));}catch{alert(tr('השמירה נכשלה – נסו שוב','تعذّر الحفظ، حاولوا مجددًا'));}finally{next.disabled=false;}};
 }
 if(activeLesson===8){const finish=node('button',tr('מעבר לפוסטר חקר','الانتقال إلى ملصق البحث'),bottom);finish.type='button';finish.onclick=()=>void finishToPoster();}
 const pdf=node('button',tr('הפקת PDF','إنشاء PDF'),bottom);pdf.type='button';pdf.onclick=async()=>{pdf.disabled=true;try{if(!readonly&&!(await window.posterEditor.flush())){alert(tr('השמירה נכשלה – נסו שוב','تعذّر الحفظ، حاولوا مجددًا'));return;}window.print();}finally{pdf.disabled=false;}};
}
function show(){if(!enabled||shown)return;shown=true;openStages.clear();lessons.find(lesson=>lesson.number===activeLesson).stages.forEach(index=>openStages.add(index));panelWasOpen=document.body.classList.contains('panel-open');document.body.classList.add('research-active');document.body.classList.remove('panel-open');root.hidden=false;render();toggle.textContent=tr('פוסטר חקר','ملصق البحث');window.scrollTo(0,0);}
function hide(){shown=false;root.hidden=true;document.body.classList.remove('research-active');if(panelWasOpen&&!readonly)document.body.classList.add('panel-open');toggle.textContent=tr('שאלות חקר','أسئلة الاستقصاء');window.dispatchEvent(new Event('resize'));}
toggle.onclick=()=>shown?void finishToPoster():show();
window.addEventListener('poster:language-changed',()=>{toggle.textContent=shown?tr('פוסטר חקר','ملصق البحث'):tr('שאלות חקר','أسئلة الاستقصاء');if(shown)render();});
window.researchWorksheet={transferAnswers,snapshot:()=>structuredClone(answers),load(data,readOnly,allowed){hide();activeLesson=requestedLesson();answers=data&&typeof data==='object'&&!Array.isArray(data)?structuredClone(data):{};readonly=readOnly;enabled=allowed;toggle.hidden=!enabled;},close(){hide();enabled=false;readonly=true;answers={};toggle.hidden=true;content.replaceChildren();},show};
})();