import { worksheetSections, worksheetProgress, migrateResearch, researchLabel, legacyNotes } from './research-schema.js';
import { prefillSpacePoster } from './research-poster.js';

(()=> {
'use strict';
const root=document.getElementById('research-sheet'), content=document.getElementById('research-content'), toggle=document.getElementById('research-toggle');
let answers={}, readonly=true, enabled=false, shown=false, panelWasOpen=false;
const openStages=new Set();
const lessons=[
 {number:5,he:'חקר הבעיה והצורך',ar:'بحث المشكلة والحاجة'},
 {number:6,he:'סדנת יצירתיות',ar:'ورشة الإبداع'},
 {number:7,he:'אפיון ותכנון הפתרון',ar:'توصيف الحل وتخطيطه'},
].map(lesson=>({...lesson,stages:worksheetSections.filter(s=>s.lesson===lesson.number).map(s=>s.section)}));
const requestedLesson=()=>{const number=Number(new URLSearchParams(location.search).get('lesson'));return lessons.some(item=>item.number===number)?number:5;};
const requestedSection=()=>{
 const params=new URLSearchParams(location.search);
 return worksheetSections.find(s=>String(s.section)===params.get('station'))?.section || (params.get('lesson')==='8'?6:null);
};
let openThrough=9;
let activeSection=requestedSection();
let activeLesson=worksheetSections[activeSection-1]?.lesson??requestedLesson();
const productTypes=[
 ['physical','מוצר פיזי','منتج مادي','▣'],
 ['smart','מוצר חכם','منتج ذكي','⚙'],
 ['app','אפליקציה','تطبيق','▯'],
 ['web','אתר אינטרנט','موقع إلكتروني','▤'],
 ['digital','מערכת דיגיטלית','نظام رقمي','▦']
];
function selectLesson(number,section=null){
 if(number>openThrough)return;
 activeSection=section;
 activeLesson=number;
 const url=new URL(location.href);url.searchParams.set('lesson',String(number));if(section)url.searchParams.set('station',section);else url.searchParams.delete('station');history.replaceState(history.state,'',url);
 const lesson=lessons.find(item=>item.number===number);
 openStages.clear();
 lesson.stages.forEach(index=>openStages.add(index));
 if(shown)render();
}
const answer = key => typeof answers[key] === 'string' ? answers[key].trim() : '';
const joined = (...keys) => keys.map(answer).filter(Boolean).join(' – ');
let researchTransfer = {};
let researchSuggestions = {};
function transferAnswers() {
 if(openThrough<8)return;
  if (readonly || !enabled) return;
  const fields = Object.keys(posterLimits);
  const values = Object.fromEntries(fields.map(id => [id, document.getElementById(id)?.value ?? '']));
  const next = prefillSpacePoster({ research: answers, values, researchTransfer }, ar() ? 'ar' : 'he', posterLimits);
  researchSuggestions = next.researchSuggestions;
  researchTransfer = next.researchTransfer;
  let altered = false;
  for (const id of fields) {
    if (next.values[id] === values[id]) continue;
    const field = document.getElementById(id);
    field.value = next.values[id];
    field.dispatchEvent(new Event('input', { bubbles: true }));
    altered = true;
  }
  if (altered) {
    window.posterEditor?.refreshResearchImport?.();
    changed();
  }
}
const posterLimits = {};
for (const id of ['poster-project','solution-type','short-desc','problem','target','research1','research2',
  'findings1','findings2','findings3','question','requirements1','requirements2','requirements3',
  'solution','use1','use2','use3','feedback','improvement','value','slogan']) {
  const field = document.getElementById(id);
  posterLimits[id] = Number(field?.dataset.max || field?.getAttribute('maxlength') || 0);
}
async function finishToPoster(){
 if(openThrough<8)return;
 if(!readonly){
  transferAnswers();
  if(!await window.posterEditor.flush().catch(()=>false)){
   alert(tr('השמירה נכשלה – נסו שוב','تعذّر الحفظ، حاولوا مجددًا'));return;
  }
 }
 hide();
 const url = new URL(location.href);
 if (url.searchParams.get('view') === 'research') url.searchParams.delete('view');
 url.searchParams.delete('lesson');url.searchParams.delete('station');url.searchParams.delete('resume');
 history.replaceState(history.state, '', url);
}
const ar=()=>new URLSearchParams(location.search).get('lang')==='ar';
const tr=(he,arabic)=>ar()?arabic:he;
function node(tag,text,parent){const e=document.createElement(tag);if(text)e.textContent=text;if(parent)parent.append(e);return e;}
function changed(){window.posterEditor?.markChanged();updateProgress();}
function updateProgress(){
 const progress=worksheetProgress(answers);
 const resume=content.querySelector('.research-resume');
 resume.hidden=true;
 content.querySelectorAll('.research-comparison tbody th').forEach((header,i)=>{
  header.textContent=researchLabel(answers,ar()?'ar':'he','idea',i);
  header.parentElement.querySelectorAll('select').forEach((select,j)=>{
   select.setAttribute('aria-label',header.textContent+' / '+researchLabel(answers,ar()?'ar':'he','requirement',j));
  });
 });
 for(const lesson of lessons){
  const questions=[...content.querySelectorAll('.research-question')].filter(q=>lesson.stages.includes(Number(q.closest('.research-stage-body')?.id.split('-').at(-1))));
  const pending=questions.filter(q=>!progress.complete.has(Number(q.dataset.question)) && !q.closest('.research-other-lesson'));
  const answered=questions.filter(q=>progress.answered.has(Number(q.dataset.question))).length;
  if(lesson.number===activeLesson && pending.length && !readonly){
   const target=pending[0];
   resume.hidden=false;
   resume.textContent=tr('לשאלה שטרם נענתה · ','إلى السؤال غير المُجاب عنه · ')+target.dataset.question;
   resume.onclick=()=>{
    const toggle=target.closest('.research-stage').querySelector('.research-stage-toggle');
    if(toggle.getAttribute('aria-expanded')==='false')toggle.click();
    target.scrollIntoView({block:'center'});
    [...target.querySelectorAll('textarea,input,select')].find(el=>!el.closest('[hidden]'))?.focus({preventScroll:true});
   };
  }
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
  ['הצורך','الحاجة',answer('q4-0')],
  ['השראה מהחלל','إلهام من الفضاء',joined('q6-0','q11-0','q11-1')],
  ['הרעיון שנבחר','الفكرة المختارة',answer('q15-0')]
 ]){
  const card=node('div','',grid);node('strong',tr(he,arabic),card);
  node('p',value||tr('עדיין לא מולא','لم يُملأ بعد'),card);
 }
 const requirements=node('div','',section);requirements.className='research-product-requirements';
 node('strong',tr('שלוש הדרישות שהגדרנו','المتطلبات الثلاثة التي حدّدناها'),requirements);
 const list=node('ol','',requirements);
 for(let index=1;index<=3;index++)node('li',answer('q5-'+index)||tr('עדיין לא מולא','لم يُملأ بعد'),list);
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
 return wrap;
}
function choices(parent,key,part){
 const multi=part[0]==='#', labels=part.slice(1).split(';'), box=node('div','',parent);box.className='research-options';
 labels.forEach((label,i)=>{
  const wrap=node('label','',box), input=node('input','',wrap);input.type=multi?'checkbox':'radio';input.name=key;input.value=String(i);input.disabled=readonly;input.checked=multi?(Array.isArray(answers[key])&&answers[key].includes(i)):answers[key]===i;
  node('span',label,wrap);
  input.addEventListener('change',()=>{if(readonly)return;if(multi){const set=new Set(Array.isArray(answers[key])?answers[key]:[]);input.checked?set.add(i):set.delete(i);answers[key]=[...set];}else answers[key]=i;sync();changed();});
 });
 const other=multi?field(parent,key+'-other',labels.at(-1)+':'):null;
 function sync(){
  if(other)other.hidden=!answers[key]?.includes?.(labels.length-1) && !(answers[key]===undefined && answer(key+'-other'));
  if(key==='q10-0'){
   const example=parent.querySelector('.research-field');
   if(example)example.hidden=answers[key]!==0;
  }
 }
 sync();
}
function comparison(question,parts){
 const table=node('table','',question);table.className='research-comparison';
 const lang=ar()?'ar':'he';
 const head=node('tr','',node('thead','',table));
 node('th',tr('רעיון / דרישה','الفكرة / المتطلب'),head);
 const caption=(kind,i)=>researchLabel(answers,lang,kind,i);
 for(let i=0;i<3;i++)node('th',caption('requirement',i),head).scope='col';
 const body=node('tbody','',table);
 for(let i=0;i<3;i++){
  const row=node('tr','',body);
  node('th',caption('idea',i),row).scope='row';
  for(let j=0;j<3;j++){
   const index=i*3+j,key='q14-'+index;
   const cell=node('td','',row),select=node('select','',cell);
   select.setAttribute('aria-label',caption('idea',i)+' / '+caption('requirement',j));
   select.disabled=readonly;
   node('option','—',select).value='';
   parts[index].slice(1).split(';').forEach((label,k)=>node('option',label,select).value=k);
   select.value=answers[key]??'';
   const print=node('span',select.selectedOptions[0]?.textContent,cell);
   print.className='research-print-value';
   select.onchange=()=>{
    if(readonly)return;
    if(select.value==='')delete answers[key];else answers[key]=Number(select.value);
    print.textContent=select.selectedOptions[0].textContent;changed();
   };
  }
 }
}
function render(){
 if(!enabled)return;
 content.replaceChildren();root.lang=ar()?'ar':'he';root.dir='rtl';root.setAttribute('aria-label',tr('שאלות חקר','أسئلة البحث'));
 const lines=window.researchSource[ar()?'ar':'he'].split('\n');

 lines.shift();
 node('h1',tr('מרחב החקר והפיתוח · SpaceTech','مساحة البحث والتطوير · SpaceTech'),content);
 const lessonNav=node('nav','',content);lessonNav.className='research-lesson-nav';lessonNav.setAttribute('aria-label',tr('מפגשי החקר','لقاءات البحث'));
 for(const lesson of lessons){
  const button=node('button','',lessonNav);button.type='button';
  node('span',lesson.number+' · '+tr(lesson.he,lesson.ar),button);
  node('small','',button).dataset.lessonProgress=lesson.number;
  button.setAttribute('aria-pressed',String(lesson.number===activeLesson));
  button.disabled=lesson.number>openThrough;
  button.onclick=()=>selectLesson(lesson.number);
 }
 const resume=node('button','',content);
 resume.type='button';resume.className='research-resume';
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
   stage.classList.toggle('research-other-lesson',activeSection?activeSection!==index:!current.stages.includes(index));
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
  if(first==='14'){comparison(question,parts);continue;}
  if(['18','19'].includes(first))question.classList.add('research-planning-grid');
  parts.forEach((part,i)=>{
   const key='q'+first+'-'+i;
   if(first==='20')node('strong',researchLabel(answers,root.lang,'requirement',i),question);
   if(part[0]==='!')node('p',part.slice(1),question);
   else if(part[0]==='#'||part[0]==='%')choices(question,key,part);
   else {
    const wrap=field(question,key,part);
    if(key==='q10-1')wrap.hidden=answers['q10-0']!==0;
   }
  });
 }
 updateProgress();
 const notes=legacyNotes(answers,root.lang);
 if(notes.length){
  const history=node('details','',content);history.className='research-history';
  node('summary',tr('תשובות נוספות מהגרסה הקודמת','إجابات إضافية من النسخة السابقة'),history);
  for(const note of notes)node('p',note,history);
 }
 const bottom=node('div','',content);bottom.className='research-actions research-actions-bottom';
 const nextLesson=lessons[lessons.indexOf(current)+1];
 const next=node('button',tr('שמירה ומעבר לשלב הבא','حفظ والانتقال إلى المرحلة التالية'),bottom);
 next.type='button';
 const nextMeeting=activeSection?worksheetSections[activeSection]?.lesson:nextLesson?.number;
 if((nextMeeting??8)>openThrough){
  next.textContent=tr('שמירה וחזרה למרחב הקבוצה','حفظ وعودة إلى مساحة المجموعة');
 }
 next.onclick=async()=>{
  next.disabled=true;
  try{
   if(!readonly){
    transferAnswers();
    if(!await window.posterEditor.flush())throw new Error('unsaved');
   }
   if((nextMeeting??8)>openThrough){
    const url=new URL('hub/',location.href);
    url.search=new URLSearchParams({mode:'cloud',lang:ar()?'ar':'he'});
    location.assign(url.href);return;
   }
   if(activeSection && activeSection<6){
    selectLesson(worksheetSections[activeSection].lesson,activeSection+1);
    window.scrollTo(0,0);return;
   }
   if(nextLesson){
    selectLesson(nextLesson.number);
    window.scrollTo(0,0);
    return;
   }
   hide();
   const url=new URL(location.href);
   for(const key of ['lesson','station','view','resume'])url.searchParams.delete(key);
   history.replaceState(history.state,'',url);
   document.querySelector('[data-tab=content]')?.click();
   window.scrollTo(0,0);
  }catch{alert(tr('השמירה נכשלה – נסו שוב','تعذّر الحفظ، حاولوا مجددًا'));}
  finally{next.disabled=false;}
 };
 const pdf=node('button',tr('הפקת PDF','إنشاء PDF'),bottom);pdf.type='button';pdf.onclick=async()=>{pdf.disabled=true;try{if(!readonly&&!(await window.posterEditor.flush())){alert(tr('השמירה נכשלה – נסו שוב','تعذّر الحفظ، حاولوا مجددًا'));return;}window.print();}finally{pdf.disabled=false;}};
}
function show(){if(!enabled||shown)return;if(activeLesson>openThrough){activeLesson=openThrough;activeSection=null;}shown=true;openStages.clear();lessons.find(lesson=>lesson.number===activeLesson).stages.forEach(index=>openStages.add(index));panelWasOpen=document.body.classList.contains('panel-open');document.body.classList.add('research-active');document.body.classList.remove('panel-open');root.hidden=false;render();toggle.textContent=tr('פוסטר חקר','ملصق البحث');window.scrollTo(0,0);
 const url=new URL(location.href);
 if(url.searchParams.get('resume')==='1'){
   url.searchParams.delete('resume');history.replaceState(history.state,'',url.href);
   const next=content.querySelector('.research-resume');
   if(next&&!next.hidden)requestAnimationFrame(()=>{if(next.isConnected&&shown&&!readonly)next.click();});
 }
}
function hide(){shown=false;root.hidden=true;document.body.classList.remove('research-active');if(panelWasOpen&&!readonly)document.body.classList.add('panel-open');toggle.textContent=tr('שאלות חקר','أسئلة الاستقصاء');window.dispatchEvent(new Event('resize'));}
toggle.onclick=()=>shown?void finishToPoster():show();
window.addEventListener('poster:language-changed',()=>{toggle.textContent=shown?tr('פוסטר חקר','ملصق البحث'):tr('שאלות חקר','أسئلة الاستقصاء');if(shown)render();});
window.researchWorksheet={get posterLocked(){return openThrough<8;},setMeeting(n){openThrough=Number.isInteger(n)&&n>=5&&n<=9?n:9;},transferAnswers,limits:posterLimits,snapshot:()=>structuredClone(answers),
 transferSnapshot:()=>structuredClone(researchTransfer), suggestions:()=>researchSuggestions,
 markPosterEdited(id){if(Object.hasOwn(posterLimits,id)){(researchTransfer.edited??={})[id]=true;delete researchSuggestions[id];}},
 load(data,readOnly,allowed,transfer,suggestions){
 researchTransfer=structuredClone(transfer??{});researchSuggestions={...suggestions};hide();activeSection=requestedSection();activeLesson=worksheetSections[activeSection-1]?.lesson??requestedLesson();answers=structuredClone(migrateResearch(data));readonly=readOnly;enabled=allowed;toggle.hidden=!enabled||openThrough<8;},close(){hide();enabled=false;readonly=true;answers={};researchTransfer={};researchSuggestions={};toggle.hidden=true;content.replaceChildren();},show};
})();