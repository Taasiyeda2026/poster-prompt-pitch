// Shared editor adapted from Spin-off db846f8. Program-specific data comes from the profile.
const G=id=>document.getElementById(id);const qs=(s,root=document)=>Array.from(root.querySelectorAll(s));const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));const esc=s=>String(s||'').replace(/[&<>\"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[ch]));const SZ={h:30,q:14,t:12};
const DEFAULT_SIZES={...SZ};
// A null poster ID selects the pre-upgrade local draft.
let localPosterId = null;
let cloudEditor = null;
let autosaveTimer = null;
let restoringDraft = true;
let draftDirty = false;
let printTitleBackup = '';
let localWrite = Promise.resolve();

let identityDefaults=null;
// Elementary redesign: retain only the explicitly retired answer keys, scoped
// to the currently opened poster. Never copy old answers into newly split fields.
let legacyPosterValues={};
let retainedValues = {};
function preserveLegacyValues(values){
  return Object.fromEntries((posterProfile.legacyValueKeys??[])
    .filter(key=>Object.hasOwn(values??{},key)).map(key=>[key,values[key]]));
}
function updateOrganismCaption(){
  const config=posterProfile.captionField;
  if(!config)return;
  const caption=document.querySelector('#'+config.imageBox+' [data-caption-field]');
  if(caption)caption.textContent=G(config.id)?.value??'';
}
function renderLegacyAnswers(){
  if(!posterProfile.legacyValueKeys)return;
  G('elementary-legacy-answers')?.remove();
  const entries=Object.entries(legacyPosterValues).filter(([,value])=>String(value??'').trim());
  if(!entries.length)return;
  const details=document.createElement('details');details.id='elementary-legacy-answers';
  const summary=document.createElement('summary');summary.textContent=editorText('תוכן שנשמר מהגרסה הקודמת');details.append(summary);
  const info=document.createElement('p');info.textContent=editorText('התוכן המקורי נשמר ללא שינוי.');details.append(info);
  for(const [key,value] of entries){
    const label=document.createElement('strong');label.textContent=editorText(posterProfile.legacyFieldLabels[key]);
    const answer=document.createElement('p');answer.textContent=String(value??'');details.append(label,answer);
  }
  G('tab-students')?.append(details);
}
function localizeIdentityDefaults() {
  identityDefaults?.localize(BG_ARABIC() ? 'ar' : 'he');
}
let rosterEdited = false;
let researchTransfer;
window.markResearchPosterEdited = id => {
  if (researchTransfer && FILL_FIELDS.some(field => field.id === id)) {
    (researchTransfer.edited ??= {})[id] = true;
  }
};
function markGroupField(event) {
  if (restoringDraft) return;
  const field = event.target;
  if (event.isTrusted && researchTransfer) window.markResearchPosterEdited(field.id.replace(/^panel-/, ''));
  identityDefaults?.edit(field.id.replace(/^panel-/, ''));
  if (field.id === 'poster-students' || field.id === 'pc-cnt' || field.closest('#pcf')) rosterEdited = true;
}
document.addEventListener('input', markGroupField, true);
document.addEventListener('change', markGroupField, true);
const BG_ARABIC = () => new URLSearchParams(location.search).get('lang') === 'ar';
const EDITOR_AR = {
  'פרטי הקבוצה':'تفاصيل المجموعة', 'משתתפים':'المشاركون', 'שמירה ושליחה':'حفظ وإرسال',
  'הכנת הדמיות':'إعداد تصوّرات', 'צבע תיאור המוצר':'لون وصف المنتج',
  'צבע רקע תיבות כלי הבינה':'لون خلفية بطاقات أدوات الذكاء الاصطناعي',
  'צבע שם האורגניזם':'لون اسم الكائن الحي', 'לוח עריכה':'لوحة التحرير',
  'סגירת לוח העריכה':'إغلاق لوحة التحرير', 'עיצוב':'تصميم', 'מילוי':'تعبئة',
  'צבע מסגרת תיבות':'لون إطار المربعات', 'צבע כותרת ראשית':'لون العنوان الرئيسي',
  'צבע תיאור הפתרון':'لون وصف الحلّ', 'צבע כותרות השאלות':'لون عناوين الأسئلة',
  'צבע תוכן התשובות':'لون نص الإجابات', 'צבע משפט הסיום':'لون الجملة الختامية',
  'שקיפות תיבות':'شفافية المربعات', 'נקה תוכן':'مسح المحتوى', 'שאלות למילוי':'أسئلة للإجابة',
  'בחרו סוג פתרון':'اختاروا نوع الحلّ',
  'תמונות המוצר – הדמיות דיגיטליות של הפתרון המתוכנן.':'صور المنتج – تصوّرات رقمية للحلّ المخطّط.',
  'כל שינוי כאן מתעדכן מיד בפוסטר.':'يظهر كل تغيير هنا فورًا على الملصق.',
  'שם בית הספר':'اسم المدرسة', 'כיתה':'الصف', 'מספר משתתפים':'عدد المشاركين',
  'שמות':'الأسماء', 'שם':'الاسم', 'לוגו':'الشعار', 'שם הפתרון':'اسم الحلّ', 'כיתה:':'الصف:',
  'בית הספר:':'المدرسة:', 'שנה':'السنة', 'שמות המשתתפים':'أسماء المشاركين',
  'תארו את הבעיה והצורך...':'صفوا المشكلة والحاجة…',
  'תארו למי הפתרון מיועד...':'صفوا الفئة التي يستهدفها الحلّ…',
  'תארו מה חקרתם ומה גיליתם...':'صفوا ما بحثتم فيه وما اكتشفتموه…',
  'כיצד ניתן...?':'كيف يمكن…؟', 'הפתרון שלנו...':'حلّنا…',
  'תחילה חקרנו... לאחר מכן תכננו... ולבסוף פיתחנו ושיפרנו...':'بحثنا أولًا… ثم خطّطنا… وأخيرًا طوّرنا وحسّنّا…',
  'תארו את האב־טיפוס או הדגם...':'صفوا النموذج الأولي أو المجسّم…',
  'בדקנו... עבד טוב... דורש שיפור...':'اختبرنا… نجح… يحتاج إلى تحسين…',
  'למדנו כי... בשלב הבא נרצה לשפר...':'تعلّمنا أنّ… وفي المرحلة التالية نريد تحسين…',
  'ה1':'الخامس 1', 'חזרה לדף הבית':'العودة إلى الصفحة الرئيسية',
  ...posterProfile.translations,
};
function editorText(text) {
  if (!BG_ARABIC()) return text;
  if(Object.hasOwn(EDITOR_AR,text))return EDITOR_AR[text];
  const m=String(text).match(/^(\d+\.\s*)(.*)$/);
  return m ? m[1]+(EDITOR_AR[m[2]]??m[2]) : (EDITOR_AR[text]??text);
}
// Capture only authored UI text and attributes, never live student answers.
const editorTextNodes=[], editorAttrs=[];
function captureEditorLanguage() {
  for(const root of [G('toolbar'),G('sp'),G('poster')]){
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode,key=node.nodeValue.trim();
      if(node.parentElement.closest('textarea,.numbered-answer,#fill-list,#pcf,#poster-background-gallery,#solution-description-heading,#slogan-output'))continue;
      if (Object.hasOwn(EDITOR_AR, key) || Object.hasOwn(EDITOR_AR, key.replace(/^\d+\.\s*/, ''))) {
        editorTextNodes.push([node, node.nodeValue, key]);
      }
    }
    for(const el of root.querySelectorAll('[placeholder],[aria-label],[title],[alt]')){
      for(const attr of ['placeholder','aria-label','title','alt']){
        const key=el.getAttribute(attr);
        if(Object.hasOwn(EDITOR_AR,key))editorAttrs.push([el,attr,key]);
      }
    }
  }
}
function applyEditorLanguage() {
  const project=G('poster-project'), projectMax=posterProfile.languageLimits[BG_ARABIC() ? 'ar' : 'he']['poster-project'];
  project.dataset.max=String(projectMax);project.maxLength=projectMax;
  const description=G('short-desc'), descriptionMax=posterProfile.languageLimits[BG_ARABIC() ? 'ar' : 'he']['short-desc'];
  description.dataset.max=String(descriptionMax);description.maxLength=descriptionMax;
  updateCounterFor(project);
  updateCounterFor(description);
  localizeIdentityDefaults();
  const lang=BG_ARABIC()?'ar':'he';
  for(const root of [G('toolbar'),G('sp'),G('poster')])root.lang=lang;
  for(const [node,original,key] of editorTextNodes)node.nodeValue=original.replace(key,editorText(key));
  for(const [el,attr,key] of editorAttrs)el.setAttribute(attr,editorText(key));
  const scroll=G('sp').querySelector('.spb'),top=scroll.scrollTop;
  const active=document.activeElement, focusId=active?.id, start=active?.selectionStart,end=active?.selectionEnd;
  renderFillPanel();renderLegacyAnswers();updateSolutionTypeHeading();updateAllCombinedFields();
  qs('#pcf .prow').forEach((row,i)=>{row.querySelector('span').textContent=(BG_ARABIC()?'ط':'ת')+(i+1);row.querySelector('input').placeholder=editorText('שם')});
  if(focusId?.startsWith('panel-')){
    const next=G(focusId);next?.focus({preventScroll:true});if(next&&start!=null)next.setSelectionRange(start,end);
  }
  scroll.scrollTop=top;
  autoWidth(G('poster-class'));autoWidth(G('poster-school'));fitPreview();
  document.fonts?.ready.then(()=>{autoWidth(G('poster-class'));autoWidth(G('poster-school'));fitPreview();});
}

const approvedBackgrounds = posterProfile.backgrounds;
const defaultBackground = approvedBackgrounds.find(entry => !entry.retired);
let selectedBackgroundId = defaultBackground?.id || '';
let selectedBackgroundVersion = defaultBackground?.version ?? null;
function backgroundVersion(entry, version){return version ? entry?.versions.find(v=>v.version===version) : entry;}
let backgroundReady = Promise.resolve(false);
let uploadedBackground = '';
let savedPosterLogo = '';
function selectPosterBackground(id, persist = false, version = null, uploaded = '') {
  uploadedBackground = uploaded;

  // Older AI drafts used the course-interface artwork as a poster background.
  // It now belongs only to the editor chrome, so migrate those drafts to the poster default.
  if(id==='ai-course'){
    id=defaultBackground?.id||'';
    version=defaultBackground?.version??null;
  }
  const source = id ? approvedBackgrounds.find(item => item.id === id) : approvedBackgrounds.find(item=>!item.retired);
  const entry = backgroundVersion(source, version);
  selectedBackgroundId = id || source?.id || '';
  selectedBackgroundVersion = version || entry?.version || null;
  const img = G('approved-bg-image');

  G('poster').classList.toggle('approved-background', Boolean(entry || uploaded));
  qs('#poster-background-gallery button').forEach(btn => {const saved=btn.dataset.savedBackgroundId;const item=approvedBackgrounds.find(e=>e.id===(saved||btn.dataset.backgroundId));const version=saved?btn.dataset.backgroundVersion:item?.version;const current=!uploaded&&item?.id===selectedBackgroundId&&version===selectedBackgroundVersion;btn.setAttribute('aria-pressed',String(current));if(saved)btn.hidden=!current;});
  G('poster-background-status').textContent = '';
  if (!entry && !uploaded) {
    img.removeAttribute('src');
    G('poster-background-status').textContent = BG_ARABIC() ? 'الخلفيات غير متاحة الآن.' : 'הרקעים אינם זמינים כרגע.';
    backgroundReady = Promise.resolve(false);
    return backgroundReady;
  }
  const src = uploaded || entry.image;
  if (img.getAttribute('src') !== src) img.src = src;
  const decoding = img.decode().then(() => true, () => {
    if (backgroundReady === decoding) G('poster-background-status').textContent =
      BG_ARABIC() ? 'تعذّر تحميل الخلفية. حاولوا مجددًا.' : 'לא ניתן לטעון את הרקע. נסו שוב.';
    return false;
  });
  backgroundReady = decoding;
  if (persist) scheduleAutosave();
  return backgroundReady;
}
window.addEventListener('poster:language-changed', () => renderBackgroundGallery());
function renderBackgroundGallery() {
  if (G('wrap').hidden) return;
  const gallery = G('poster-background-gallery');
  gallery.replaceChildren();
  gallery.previousUpload?.remove();
  G('poster-background-label').textContent = BG_ARABIC() ? 'اختيار خلفية الملصق' : 'בחירת רקע לפוסטר';
  let backgroundNumber=0;
  approvedBackgrounds.filter(entry=>!entry.retired).forEach((entry, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.backgroundId = entry.id;
    const label = entry.label?.[BG_ARABIC()?'ar':'he'] ?? ((BG_ARABIC() ? 'خلفية ' : 'רקע ') + (/^bg\d+$/.test(entry.id) ? entry.id.slice(2) : ++backgroundNumber));
    btn.title = label;
    btn.setAttribute('aria-label', label);
    const thumb = document.createElement('img');
    thumb.src = entry.thumb;
    thumb.alt = '';
    thumb.loading = 'lazy';
    thumb.decoding = 'async';
    const caption = document.createElement('span');
    caption.textContent = label;
    btn.append(thumb, caption);
    btn.addEventListener('click', () => selectPosterBackground(entry.id, true));
    gallery.append(btn);
  });
  const selected=approvedBackgrounds.find(e=>e.id===selectedBackgroundId);
  if(selected&&(selected.retired||selectedBackgroundVersion!==selected.version)){
    const saved=backgroundVersion(selected,selectedBackgroundVersion);
    if(saved){
      const btn=document.createElement('button');btn.type='button';btn.dataset.savedBackgroundId=selected.id;btn.dataset.backgroundVersion=saved.version;
      const img=document.createElement('img');img.src=saved.thumb;img.alt='';const label=document.createElement('span');label.textContent=BG_ARABIC()?'الخلفية المحفوظة':'הרקע השמור';btn.append(img,label);
      btn.addEventListener('click',()=>selectPosterBackground(selected.id,true,saved.version));gallery.append(btn);
    }
  }
  if (!cloudEditor?.readOnly) {
    window.PosterDraftFields.backgroundUpload(gallery, BG_ARABIC(), read => {
      const ownsRead = PosterWorkspace.current();
      const pending = read.then(source => {
        if (!source || !ownsRead()) return;
        selectPosterBackground(selectedBackgroundId, true, selectedBackgroundVersion, source);
      });
      pendingImageReads.add(pending);
      pending.finally(() => pendingImageReads.delete(pending)).catch(() => {});
    });
  }
  selectPosterBackground(selectedBackgroundId,false,selectedBackgroundVersion,uploadedBackground);
}


function queueLocalWrite(operation) {
  const pending = localWrite.then(operation);
  localWrite = pending.catch(() => {});
  return pending;
}
function collectDraft(){const values={...retainedValues};if(typeof FILL_FIELDS!=='undefined')FILL_FIELDS.forEach(f=>{const el=G(f.id);if(el)values[f.id]=el.value||''});for(const id of ['poster-school','poster-class','poster-students'])values[id]=G(id).value||'';const logoHeader=logoHeaderSettings();return{version:1,savedAt:Date.now(),language:BG_ARABIC()?'ar':'he',values,researchTransfer,participants:qs('.prow input').map(input=>input.value),identityAuto:identityDefaults?.state(),rosterEdited,design:{bgColor:G('bg-color')?.value||'#071325',borderColor:G('border-color')?.value||'#58e7ff',projectColor:G('project-color')?.value||'#eefbff',descriptionColor:G('description-color')?.value||'#d7ebff',...(G('organism-caption-color')?{organismCaptionColor:G('organism-caption-color').value}:{}),qColor:G('q-color')?.value||'#eefbff',tColor:G('t-color')?.value||'#e6f6ff',sloganColor:G('slogan-color')?.value||'#ffffff',arrowColor:G('arrow-color')?.value||'#58e7ff',aiToolCardBg:G('ai-tool-bg-color')?.value||'#eef4ff',opacity:String(boxOpacityActual()),sizes:{...SZ},glow:{...glowState},glowIntensity:{...glowIntensity},typography:posterTypography?.getState()||{},logoHeader:{show:logoHeader.show,ornament:logoHeader.ornament,fill:logoHeader.fill,stroke:logoHeader.stroke,opacity:logoHeader.opacity,strokeManual:logoHeaderStrokeManual},bgId:selectedBackgroundId,bgVersion:selectedBackgroundVersion},images:{main:G('img-main')?.getAttribute('src')||'',one:G('img-1')?.getAttribute('src')||'',two:G('img-2')?.getAttribute('src')||'',background:uploadedBackground,logo:savedPosterLogo,}}}
async function saveDraft() {
  clearTimeout(autosaveTimer);
  if (restoringDraft || !draftDirty) return;
  if (cloudEditor?.readOnly) return;
  const draft = collectDraft();
  const active = cloudEditor;
  const ownsSave = PosterWorkspace.current();
  draftDirty = false;
  try {
    if (active) {
      await active.save(draft);
    } else {
      const id = localPosterId;
      await queueLocalWrite(() => posterDrafts.write(id, draft));
    }
  } catch (error) {
    if (ownsSave() && cloudEditor === active) draftDirty = true;
    if (!cloudEditor) console.warn('Poster autosave failed', error);
  }
}

function scheduleAutosave() {
  if (restoringDraft || cloudEditor?.readOnly) return;
  draftDirty = true;
  if (cloudEditor) window.dispatchEvent(new Event('poster:dirty'));
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(saveDraft, 300);
}
function restoreImage(src,imgId,phId){const img=G(imgId),ph=G(phId);if(!img||!ph)return;if(src){img.src=src;img.classList.add('show');ph.style.display='none'}else{img.removeAttribute('src');img.classList.remove('show');ph.style.display='flex'}}
function applyLogoHeaderDraft(d){
 const lh=d?.logoHeader||{};
 if(G('logo-frame-show'))G('logo-frame-show').value=lh.show===false?'off':'on';
 if(G('logo-frame-ornament'))G('logo-frame-ornament').value=lh.ornament===false?'off':'on';
 if(G('logo-frame-color'))G('logo-frame-color').value=/^#[0-9a-f]{6}$/i.test(lh.fill||'')?lh.fill:'#f3f6fa';
 logoHeaderStrokeManual=Boolean(lh.strokeManual);
 if(G('logo-frame-stroke'))G('logo-frame-stroke').value=/^#[0-9a-f]{6}$/i.test(lh.stroke||'')?lh.stroke:(G('border-color')?.value||'#58e7ff');
 if(G('logo-frame-opacity'))G('logo-frame-opacity').value=String(clamp(Number(lh.opacity??92),30,100));
}
async function applyDraft(draft, { ownsLoad = PosterWorkspace.current() } = {}){restoringDraft=true;try{legacyPosterValues=preserveLegacyValues(draft.values);const fields = new Set([...FILL_FIELDS.map(field => field.id), 'poster-school', 'poster-class', 'poster-students']);
  retainedValues = Object.fromEntries(Object.entries(draft.values ?? {}).filter(([id]) => !fields.has(id)));
  for (const id of fields) if (G(id) && Object.hasOwn(draft.values ?? {}, id)) G(id).value = String(draft.values[id] ?? '');const d=draft.design||{};
  for (const [key, size] of Object.entries(DEFAULT_SIZES)) {
    const saved = Number(d.sizes?.[key]);
    SZ[key] = Number.isFinite(saved) && saved >= 8 && saved <= 100 ? saved : size;
  }
  if(d.bgColor&&G('bg-color'))G('bg-color').value=d.bgColor;if(d.borderColor&&G('border-color'))G('border-color').value=d.borderColor;G('q-color').value=/^#[0-9a-f]{6}$/i.test(d.qColor||'')?d.qColor:'#eefbff';G('project-color').value=/^#[0-9a-f]{6}$/i.test(d.projectColor||'')?d.projectColor:G('q-color').value;G('description-color').value=/^#[0-9a-f]{6}$/i.test(d.descriptionColor||'')?d.descriptionColor:(posterProfile.theme['description-color']||'#d7ebff');if(G('organism-caption-color'))G('organism-caption-color').value=/^#[0-9a-f]{6}$/i.test(d.organismCaptionColor||'')?d.organismCaptionColor:'#254f39';if(d.tColor&&G('t-color'))G('t-color').value=d.tColor;G('slogan-color').value=/^#[0-9a-f]{6}$/i.test(d.sloganColor||'')?d.sloganColor:'#ffffff';G('arrow-color').value=/^#[0-9a-f]{6}$/i.test(d.arrowColor||'')?d.arrowColor:'#58e7ff';if(G('ai-tool-bg-color'))G('ai-tool-bg-color').value=/^#[0-9a-f]{6}$/i.test(d.aiToolCardBg||'')?d.aiToolCardBg:'#eef4ff';if(d.opacity!=null&&G('box-opacity'))G('box-opacity').value=String(clamp((Number(d.opacity)-30)/.7,0,100));for(const kind of activeGlowKinds()){const mode=d.glow?.[kind];if(['none','light','dark'].includes(mode))glowState[kind]=mode;glowIntensity[kind]=PosterGlowControls.clampIntensity(d.glowIntensity?.[kind],100,PosterGlowControls.maxIntensity(kind))}if(isAiPosterTemplate()){glowState.slogan='none';glowIntensity.slogan=0;}if(posterTypography)await Promise.race([posterTypography.setState(d.typography),new Promise(resolve=>setTimeout(resolve,4000))]);if (!ownsLoad()) return;applyLogoHeaderDraft(d);selectPosterBackground(d.bgId,false,d.bgVersion || approvedBackgrounds.find(e=>e.id===d.bgId)?.legacyVersion,draft.images?.background);renderBackgroundGallery();savedPosterLogo=draft.images?.logo||'';restoreImage(draft.images?.main,'img-main','img-main-ph');restoreImage(draft.images?.one,'img-1','img-1-ph');restoreImage(draft.images?.two,'img-2','img-2-ph');G('logo-img').src=posterProfile.brand.logo;G('logo-img').style.display='block';G('logo-txt').style.display='none';setParts(draft.participants?.length || 1,(draft.participants ?? []).map(name=>String(name??'')),true);localizeIdentityDefaults();updateSolutionTypeHeading();updateAllCombinedFields();renderLegacyAnswers();renderFillPanel();qs('.limited').forEach(updateCounterFor);autoWidth(G('poster-class'));autoWidth(G('poster-school'));applyDesign();applyAllGlow();glowControls?.refresh();applyLayout();fitPreview()}finally{if(ownsLoad())restoringDraft=false}}
async function offerRestoreDraft(ownsLoad = PosterWorkspace.current()) {
  restoringDraft = true;
  const editor = [G('toolbar'), G('sp'), G('wrap')];
  editor.forEach(element => { element.inert = true; });
  try {
    const draft = await posterDrafts.read(localPosterId);
    if (ownsLoad() && draft && confirm('נמצאה טיוטה של הפוסטר שנשמרה אוטומטית בדפדפן. לשחזר אותה?')) {
      await applyDraft(draft, { ownsLoad });
    }
  } catch (error) {
    console.warn('Poster restore failed', error);
  } finally {
    if (ownsLoad()) {
      restoringDraft = false;
      editor.forEach(element => { element.inert = false; });
    }
  }
}
function wireAutosave(){document.addEventListener('input',e=>{if(e.target?.matches?.('#wrap input,#wrap textarea,#sp input,#sp textarea,#sp select'))scheduleAutosave()},true);document.addEventListener('change',e=>{if(e.target?.matches?.('#wrap input,#wrap textarea,#sp input,#sp textarea,#sp select'))scheduleAutosave()},true);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveDraft()})}
function fitPreview(){if(window.matchMedia?.('print')?.matches)return;const poster=G('poster');if(!poster)return;const narrow=window.innerWidth<=720;const panel=document.body.classList.contains('panel-open')&&!narrow;const reserved=panel?380:40;const available=Math.max(260,window.innerWidth-reserved);const scale=Math.max(.33,Math.min(1,available/824));/* Preview-only scale: shared sizing for every poster editor (core/preview-scale.js). Never shrinks to the viewport height. */const previewScale=window.PosterPreviewScale?window.PosterPreviewScale.compute():scale;if(window.PosterPreviewScale)window.PosterPreviewScale.apply(poster,previewScale);else poster.style.zoom=String(previewScale);fitSolutionDescription();fitSlogan();fitElementaryAnswers();refreshContentGlows()}
// Size individual elementary answers only if they actually overflow their
// allotted box. No global scaling or mutation of the student's text.
function fitElementaryAnswers(){
  if(!posterProfile.captionField || !G('poster')?.offsetWidth)return;
  for(const field of qs('#poster .box textarea:not([hidden])')){
    field.style.removeProperty('--elementary-answer-size');
    const centered=field.closest('#c-problem,#c-need,#c-feedback,#c-improvement');
    if(centered){field.style.height='auto';field.style.flex='1 1 auto';}
    if(!field.clientHeight)continue;
    const base=parseFloat(getComputedStyle(field).fontSize);
    const min=field.id==='question'?14:12;
    for(let size=base;field.scrollHeight>field.clientHeight+1&&size>min;){
      size=Math.max(min,size-.5);
      field.style.setProperty('--elementary-answer-size',size+'px');
    }
    if(centered){const maxHeight=field.clientHeight;field.style.flex='0 0 auto';field.style.height='0px';field.style.height=Math.min(maxHeight,field.scrollHeight+2)+'px';}
  }
}
function posterAnswersOverflow() {
  fitElementaryAnswers();
  return qs('#poster .box textarea:not([hidden]), #poster .numbered-answer')
    .some(answer => answer.clientHeight > 0 && answer.scrollHeight > answer.clientHeight + 2);
}

async function producePdf(print) {
  if (restoringDraft) return;
  // editor.open may still be assigning the background decode promise; wait for it.
  let backgroundOk = await backgroundReady;
  if (!backgroundOk) {
    const image = G('approved-bg-image');
    if (image?.getAttribute('src')) {
      try {
        await image.decode();
        backgroundReady = Promise.resolve(true);
        backgroundOk = true;
      } catch {
        backgroundOk = false;
      }
    } else {
      for (let attempt = 0; attempt < 40 && !(backgroundOk = await backgroundReady); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    }
  }
  if (!backgroundOk) {
    alert(BG_ARABIC() ? 'تعذّر تحميل الخلفية للطباعة.' : 'הרקע לא נטען. נסו שוב לפני ההדפסה.');
    return;
  }
  try { await window.refreshSchoolLogo?.(); } catch { alert(BG_ARABIC()?'تعذّر تحميل شعار المدرسة. حاولوا مجددًا.':'לא ניתן לטעון את לוגו בית הספר. נסו שוב.');return; }
  try {
    if (!await window.posterEditor.flush()) throw new Error('unsaved');
  } catch {
    alert(BG_ARABIC() ? 'تعذّر حفظ التغييرات.' : 'השינויים טרם נשמרו. נסו שוב.');
    return;
  }
  if (!await ensurePosterFontsForPrint()) {
    alert(BG_ARABIC() ? 'تعذّر تحميل الخط للطباعة.' : 'הפונט שנבחר לא נטען להדפסה. נסו שוב.');
    return;
  }
  try {
    await Promise.all(qs('#poster img[src]').map(image => image.decode()));
  } catch {
    alert(BG_ARABIC() ? 'تعذّر تحميل صورة للطباعة.' : 'לא ניתן לטעון תמונה להדפסה.');
    return;
  }
  fitSolutionDescription();
  fitSlogan();
  if (typeof print !== 'function' && posterAnswersOverflow()) {
    G('poster-submit-status').textContent = BG_ARABIC()
      ? 'بعض الإجابات لا تتسع للطباعة. اختصروا النص ثم حاولوا مجددًا.'
      : 'חלק מהתשובות אינן נכנסות בהדפסה. קצרו את הטקסט ונסו שוב.';
    return;
  }
  refreshContentGlows();
  if (typeof print === 'function') return print();
  printTitleBackup = document.title;
  const project = G('poster-project').value.trim();
  document.title = project ? project + ' – ' + posterProfile.brand.title : posterProfile.brand.title;
  window.print();
}
const LAYOUT = Object.fromEntries(posterProfile.boxes.map(({ id, left, top, width, height }) => [id, { left, top, width, height }]));
function positionFlowArrows(){[['c-feedback','c-improvement','arrow-feedback-improvement'],['c-improvement','c-value','arrow-improvement-value']].forEach(([fromId,toId,arrowId])=>{const from=G(fromId),to=G(toId),arrow=G(arrowId);if(!from||!to||!arrow)return;const arrowWidth=28,left=from.offsetLeft+(from.offsetWidth/2)-(arrowWidth/2),gap=2,top=from.offsetTop+from.offsetHeight+gap,end=to.offsetTop-gap,height=Math.max(14,end-top);Object.assign(arrow.style,{left:left+'px',top:top+'px',height:height+'px'})})}
function applyLayout(){Object.entries(LAYOUT).forEach(([id,p])=>{const el=G(id);if(!el)return;Object.assign(el.style,{left:p.left+'px',top:p.top+'px',width:p.width+'px',height:p.height+'px'})});if(posterProfile.headerMode==='compact-legacy'){imageSlots['main-image-box']={...LAYOUT['main-image-box']};imageSlots['img-pair']={...LAYOUT['img-pair']};layoutPosterHeader();updatePosterImageLayout();return;}const fb=LAYOUT['c-feedback'];Object.assign(G('process-surface').style,{left:fb.left+'px',top:posterProfile.processSurface.top+'px',width:fb.width+'px',height:posterProfile.processSurface.height+'px'});imageSlots['main-image-box']={...LAYOUT['main-image-box']};imageSlots['img-pair']={...LAYOUT['img-pair']};if(G('poster')?.offsetWidth)layoutPosterHeader();else{updatePosterImageLayout();positionFlowArrows()}}function togglePanel(){document.body.classList.toggle('panel-open');setTimeout(fitPreview,230)}function openTab(name){document.body.classList.add('panel-open');setTimeout(fitPreview,230);qs('.sptab').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));qs('.tp').forEach(p=>p.classList.toggle('active',p.id==='tab-'+name));if(name==='content')renderFillPanel();PosterWorkspace.updateStep(name)}
const FILL_FIELDS = posterProfile.questions.map(field => ({ ...field, label: field.label.he, kind: field.kind === "productType" ? "select" : field.kind === "text" ? "input" : "textarea", combine: posterProfile.answerGroups.find(group => group.fields.includes(field.id))?.boxId.slice(2) }));
function panelCounterText(src){const max=parseInt(src?.dataset?.max||src?.getAttribute?.('maxlength')||0,10);if(!max)return editorText('חופשי');return `${(src.value||'').length}/${max}`}function updatePanelCounter(id){const src=G(id),c=G('panel-counter-'+id);if(!src||!c)return;const max=parseInt(src.dataset.max||src.getAttribute('maxlength')||0,10);c.textContent=panelCounterText(src);c.classList.toggle('full',!!max&&(src.value||'').length>=max);c.classList.toggle('good',!!max&&(src.value||'').length>0&&(src.value||'').length<max)}
const COMBINED_FIELDS = Object.fromEntries(posterProfile.answerGroups.map(group => [group.boxId.slice(2), { ids: group.fields, outs: group.fields.map(id => id + "-out"), placeholders: group.placeholders, max: group.maxLength }]));
function updateCombinedField(key){const cfg=COMBINED_FIELDS[key];if(!cfg)return;let total=0,hasText=false;cfg.ids.forEach((id,i)=>{const src=G(id),out=G(cfg.outs[i]),val=(src?.value||'').trim();total+=(src?.value||'').length;if(val)hasText=true;if(out)out.textContent=val||editorText(cfg.placeholders[i]);updatePanelCounter(id)});const display=G(key);if(display)display.classList.toggle('empty',!hasText);if(display?.classList.contains('ai-tool-pairs'))for(const card of display.querySelectorAll('.ai-tool-card'))card.hidden=!Array.from(card.querySelectorAll('span')).some(node=>node.textContent.trim());qs(`.counter[data-for="${key}"]`).forEach(c=>{c.textContent=`${total}/${cfg.max}`;c.classList.toggle('full',total>=cfg.max);c.classList.toggle('good',total>0&&total<cfg.max)})}function updateAllCombinedFields(){Object.keys(COMBINED_FIELDS).forEach(updateCombinedField);updateSlogan();updateOrganismCaption()}function syncPanelField(id){const src=G(id),dst=G('panel-'+id);if(!src||!dst||document.activeElement===dst)return;dst.value=src.value||'';updatePanelCounter(id)}
const SOLUTION_TYPES = posterProfile.productTypes.map(({ id, label }) => [id, label.he]);
function solutionTypeLabel(){const choice=SOLUTION_TYPES.find(([id])=>id===G('solution-type').value);return choice?editorText(choice[1]):''}
const imageSlots={'main-image-box':{...LAYOUT['main-image-box']},'img-pair':{...LAYOUT['img-pair']}};
function updatePosterImageLayout(){
 if(posterProfile.independentImages)return;
 const kind=G('solution-type').value;
 const product = posterProfile.productTypes.find(item => item.id === kind);
 const [axisX, axisY] = product?.imageAspectRatio.split(':').map(Number) ?? [0, 1];
 const ratio = axisX / axisY;
 const fit=(width,height)=>ratio?{width:Math.min(width,height*ratio),height:Math.min(height,width/ratio)}:{width,height};
 for(const [id,pair] of [['main-image-box',false],['img-pair',true]]){
  const single=pair && product?.secondarySlots === 1;
  const original=imageSlots[id];
  const pairGap=pair && product?.spreadSecondarySlots ? Math.max(10, original.width - 2 * original.height * ratio) : 10;
  const size=fit(pair&&!single?(original.width-pairGap)/2:original.width,original.height);
  const width=pair&&!single?size.width*2+pairGap:size.width,height=size.height;
  if(pair){G('image-box-2').style.display=single?'none':'';G(id).style.gridTemplateColumns=single?'1fr':'1fr 1fr';G(id).style.gap=pairGap+'px';G(id).style.direction=product?.imageDirection ?? '';}
  Object.assign(G(id).style,{left:(original.left+(original.width-width)/2)+'px',top:(original.top+(original.height-height)/2)+'px',width:width+'px',height:height+'px'});
 }
}
function fitSlogan(){if(G('slogan-output'))G('slogan-output').style.fontSize='15px'}
function updateSlogan(){if(!G('slogan-output')||!G('slogan'))return;G('slogan-output').firstElementChild.textContent=(G('slogan').value||'').replace(/\s+/g,' ').trim();fitSlogan()}
function placeColumn(boxes,top,bottom){
 const n=boxes.length,nGaps=Math.max(1,n-1);
 const start=Math.round(top),end=Math.round(bottom);
 const sum=boxes.reduce((s,b)=>s+b.h,0);
 const free=Math.max(0,end-start-sum),base=Math.floor(free/nGaps);
 let rem=free-base*nGaps;
 const gaps=Array(nGaps).fill(base);
 // Uniform vertical gaps (±1px). Keep the first two gaps identical for the top trio.
 if(nGaps>=2){
  for(let i=nGaps-1;i>=2&&rem>0;i--,rem--) gaps[i]++;
  while(rem>=2){gaps[0]++;gaps[1]++;rem-=2}
  if(rem>0){gaps[nGaps-1]++;rem=0}
 }else if(nGaps===1){gaps[0]+=rem;rem=0}
 let y=start;const placed=[];
 for(let i=0;i<n;i++){
  placed.push({...boxes[i],top:y});
  y+=boxes[i].h+(i<nGaps?gaps[i]:0);
 }
 return {placed,gap:gaps[0]||0};
}
// App layout: two aligned question rows, three equally sized phone screens,
 // then two balanced columns. Existing image nodes and saved IDs stay intact.
function reflowAppPoster(contentTop,contentBottom){
 const left=LAYOUT['c-solution'],right=LAYOUT['c-problem'],bottom=Math.round(contentBottom),start=Math.round(contentTop);
 const gap=12,row1=LAYOUT['c-solution'].height,row2=LAYOUT['c-use'].height,processH=posterProfile.processSurface.height,researchH=LAYOUT['c-research'].height;
 const lowerH=processH+gap+researchH;
 const imageTop=start+row1+gap+row2+gap;
 const lowerTop=bottom-lowerH;
 const imageH=Math.max(1,Math.min(280,lowerTop-gap-imageTop));
 const imageW=imageH*9/16;
 const fullW=right.left+right.width-left.left;
 // Three screens with equal outer and inner horizontal spacing.
 const screenGap=(fullW-3*imageW)/4;
 const screenTop=imageTop+(lowerTop-gap-imageTop-imageH)/2;
 const place=(id,x,y,w,h)=>Object.assign(G(id).style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
 const compactRow1 = Math.round(row1 * 0.88), compactRow2 = Math.round(row2 * 0.88);
 const secondRowTop = start + compactRow1 + gap;
 place('c-solution',left.left,start,left.width,compactRow1);
 place('c-problem',right.left,start,right.width,compactRow1);
 place('c-use',left.left,secondRowTop,left.width,compactRow2);
 place('c-target',right.left,secondRowTop,right.width,compactRow2);
 imageSlots['main-image-box']={left:left.left+screenGap,top:screenTop,width:imageW,height:imageH};
 imageSlots['img-pair']={left:left.left+2*screenGap+imageW,top:screenTop,width:2*imageW+screenGap,height:imageH};
 const fb=LAYOUT['c-feedback'],inset=8,boxH=LAYOUT['c-feedback'].height,between=(processH-2*inset-3*boxH)/2;
 place('process-surface',fb.left,lowerTop,fb.width,processH);
 ['c-feedback','c-improvement','c-value'].forEach((id,i)=>place(id,fb.left,lowerTop+inset+i*(boxH+between),fb.width,boxH));
 place('c-research',left.left,bottom-researchH,left.width,researchH);
 for (const id of ['c-question','c-findings','c-requirements']) {
  Object.assign(G(id).style, { left: right.left + 'px', width: right.width + 'px' });
 }
 const slogan=LAYOUT['c-slogan'];place('c-slogan',slogan.left,slogan.top,slogan.width,slogan.height);
 updatePosterImageLayout();
 centerLowerRight(['c-question','c-findings','c-requirements'], bottom);
 positionFlowArrows();
}
// Center the original boxes in the space after the rendered right image.
function centerLowerRight(ids, bottom) {
  const image = G('img-pair');
  const top = parseFloat(image.style.top) + parseFloat(image.style.height);
  const boxesHeight = ids.reduce((sum, id) => sum + LAYOUT[id].height, 0);
  const spare = Math.max(0, bottom - top - boxesHeight);
  const gapCount = ids.length - 1;
  const evenSpacing = spare / (ids.length + 1);
  const outerMinimum = Math.min(6, evenSpacing);
  const gap = ids.length === 3
    ? Math.min(27, (spare - 2 * outerMinimum) / gapCount)
    : Math.min(12, evenSpacing);
  let y = top + (spare - gap * gapCount) / 2;
  for (const id of ids) {
    const { height } = LAYOUT[id];
    Object.assign(G(id).style, { top: y + 'px', height: height + 'px' });
    y += height + gap;
  }
}

function reflowPosterBody(contentTop,contentBottom){
 if (posterProfile.layoutMode === 'fixed') { updatePosterImageLayout(); positionFlowArrows(); return; }
 const product = posterProfile.productTypes.find(item => item.id === G('solution-type').value);
 if (product?.layout === 'three-screens') { reflowAppPoster(contentTop, contentBottom); return; }
 const col=LAYOUT['c-solution'],extra=Math.max(0,(contentBottom-contentTop)-(contentBottom-Math.min(LAYOUT['c-problem'].top,LAYOUT['c-solution'].top)));
 const mainBase=LAYOUT['main-image-box'].height,pairBase=LAYOUT['img-pair'].height;
 const mainGrow=Math.min(mainBase*.18,extra*.45),pairGrow=Math.min(pairBase*.18,extra*.4);
 const web = product?.layout === 'single-secondary';
 const processBoxH=LAYOUT['c-feedback'].height,processH=posterProfile.processSurface.height;
 const mainSize=web?Math.min(156,Math.max(100,Math.round((contentBottom-contentTop)-LAYOUT['c-solution'].height-LAYOUT['c-use'].height-LAYOUT['c-research'].height-processH-32))):Math.round(mainBase+mainGrow);
 const pairH=web?Math.min(180,Math.round(156+extra*.25)):Math.round(pairBase+pairGrow);
 // Keep a stable process-unit footprint; remaining slack balances the gaps above it.
 const right=placeColumn([
  {id:'c-problem',h:LAYOUT['c-problem'].height},
  {id:'c-target',h:LAYOUT['c-target'].height},
  {id:'c-question',h:LAYOUT['c-question'].height},
  {id:'img-pair',h:pairH,slot:true},
  ...(!web?[{id:'c-research',h:LAYOUT['c-research'].height}]:[]),
  {id:'c-findings',h:LAYOUT['c-findings'].height},
  {id:'c-requirements',h:LAYOUT['c-requirements'].height},
 ],contentTop,contentBottom);
 const left=placeColumn([
  {id:'c-solution',h:LAYOUT['c-solution'].height},
  ...(web?[
   {id:'c-use',h:LAYOUT['c-use'].height},
   {id:'main-image-box',h:mainSize,slot:true},
   {id:'c-research',h:LAYOUT['c-research'].height}
  ]:[
   {id:'main-image-box',h:mainSize,slot:true},
   {id:'c-use',h:LAYOUT['c-use'].height}
  ]),
  {id:'_process',h:processH},
 ],contentTop,contentBottom);
 for(const item of [...right.placed,...left.placed]){
  if(item.id==='_process')continue;
  const base=LAYOUT[item.id];
  if(item.slot){
   if(item.id==='main-image-box'){
    const width=Math.min(col.width,web?mainSize*16/9:mainSize);
    imageSlots[item.id]={left:col.left+(col.width-width)/2,top:item.top,width,height:mainSize};
   }else imageSlots[item.id]={left:base.left,top:item.top,width:base.width,height:item.h};
   continue;
  }
  Object.assign(G(item.id).style,{left:(web&&item.id==='c-research'?col.left:base.left)+'px',top:Math.round(item.top)+'px',width:base.width+'px',height:item.h+'px'});
 }
 // These layouts keep their original image slots and column ordering.
 const topHeight = Math.round(Math.max(LAYOUT['c-solution'].height, LAYOUT['c-problem'].height) * 0.88);
 for (const id of ['c-solution', 'c-problem']) G(id).style.height = topHeight + 'px';
 if (web) {
  G('c-use').style.height = Math.round(LAYOUT['c-use'].height * 0.88) + 'px';
  G('c-target').style.height = Math.round(LAYOUT['c-use'].height * 0.88) + 'px';
  const rowTop = Math.round(contentTop) + topHeight + 12 + 'px';
  G('c-target').style.top = rowTop;
  G('c-use').style.top = rowTop;
 } else {
  G('c-target').style.height = Math.round(LAYOUT['c-target'].height * 0.88) + 'px';
 }
 const lowerIds = web ? ['c-findings', 'c-requirements'] : ['c-research', 'c-findings', 'c-requirements'];
 let processTop=Math.round(left.placed.find(item=>item.id==='_process').top);
 const fb=LAYOUT['c-feedback'];
 // Pin surface to the shared column end; equal 8px outer insets + equal mid gaps.
 let surfaceH=Math.round(contentBottom)-processTop;
 // Drop 1px from the top when needed so both outer insets stay exactly 8px.
 if(((surfaceH-3*processBoxH-16)&1)===1){processTop+=1;surfaceH-=1}
 const topInset=8,between=(surfaceH-3*processBoxH-2*topInset)/2;
 Object.assign(G('process-surface').style,{left:fb.left+'px',top:processTop+'px',width:fb.width+'px',height:surfaceH+'px'});
 ['c-feedback','c-improvement','c-value'].forEach((id,i)=>{
  Object.assign(G(id).style,{left:fb.left+'px',top:Math.round(processTop+topInset+i*(processBoxH+between))+'px',width:fb.width+'px',height:processBoxH+'px'});
 });
 Object.assign(G('c-slogan').style,{left:LAYOUT['c-slogan'].left+'px',top:LAYOUT['c-slogan'].top+'px',width:LAYOUT['c-slogan'].width+'px',height:LAYOUT['c-slogan'].height+'px'});
 updatePosterImageLayout();
 centerLowerRight(lowerIds, Math.round(contentBottom));
 positionFlowArrows();
}
const LOGO_HEADER={height:72,taasi:52,schoolMaxH:52,schoolMaxW:96,padRight:14,padLeft:34,padY:10,gap:10,divider:1,maxWidth:220,diag:34,curve:16};
let logoHeaderStrokeManual=false;
function logoHeaderSettings(){
 const show=(G('logo-frame-show')?.value||'on')!=='off';
 const ornament=(G('logo-frame-ornament')?.value||'on')!=='off';
 const fill=/^#[0-9a-f]{6}$/i.test(G('logo-frame-color')?.value||'')?G('logo-frame-color').value:'#f3f6fa';
 const stroke=/^#[0-9a-f]{6}$/i.test(G('logo-frame-stroke')?.value||'')?G('logo-frame-stroke').value:(G('border-color')?.value||'#58e7ff');
 const opacity=clamp(parseInt(G('logo-frame-opacity')?.value||'92',10),30,100);
 return {show,ornament,fill,stroke,opacity};
}
function updateLogoHeaderSvg(width,height){
 const svg=G('logo-header-svg');if(!svg)return;
 const cfg=logoHeaderSettings();
 const w=Math.max(76,Math.round(width)),h=Math.round(height||LOGO_HEADER.height);
 const diag=Math.min(LOGO_HEADER.diag,Math.round(w*0.28)),curve=Math.min(LOGO_HEADER.curve,Math.round(h*0.3));
 const tipY=Math.round(h*0.62);
 // Geometric path in absolute px so stroke width stays sharp when width changes.
 const fillPath=`M ${w} 0 L ${diag} 0 L 0 ${tipY} Q 0 ${h} ${curve} ${h} L ${w} ${h} Z`;
 const strokePath=`M ${diag} 0 L 0 ${tipY} Q 0 ${h} ${curve} ${h} L ${w} ${h}`;
 const gradId='logoHeaderGrad';
 svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
 svg.setAttribute('width',String(w));
 svg.setAttribute('height',String(h));
 svg.innerHTML=`<defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="88%" y2="100%"><stop offset="0%" stop-color="#ffffff"/><stop offset="45%" stop-color="${cfg.fill}"/><stop offset="100%" stop-color="#cfd6e0"/></linearGradient></defs><path d="${fillPath}" fill="url(#${gradId})"/><path d="${strokePath}" fill="none" stroke="${cfg.stroke}" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round"/>`;
 const ornament=G('logo-header-ornament');
 if(ornament)ornament.style.color=cfg.stroke;
}
function layoutLogoHeader(){
 const area=G('logo-header')||document.querySelector('#poster .logo-area');
 const schoolBox=G('school-logo-box'),schoolImg=G('school-logo-img'),logoBox=G('logo-box'),divider=G('logo-header-divider');
 if(!area||!logoBox)return;
 const cfg=logoHeaderSettings();
 const poster=G('poster');
 const maxWidth=Math.min(LOGO_HEADER.maxWidth,Math.max(96,Math.round((poster?.offsetWidth||794)*0.38)));
 area.style.maxWidth=maxWidth+'px';
 area.classList.toggle('is-frame-on',cfg.show);
 area.classList.toggle('is-frame-off',!cfg.show);
 area.classList.toggle('is-ornament-off',!cfg.ornament);
 area.style.setProperty('--logo-header-fill',cfg.fill);
 area.style.setProperty('--logo-header-stroke',cfg.stroke);
 area.style.setProperty('--logo-header-opacity',String(cfg.opacity/100));
 if(G('logo-frame-op-v'))G('logo-frame-op-v').textContent=cfg.opacity+'%';
 Object.assign(logoBox.style,{width:LOGO_HEADER.taasi+'px',height:LOGO_HEADER.taasi+'px',visibility:'visible'});
 const hasSchool=Boolean(schoolBox&&!schoolBox.hidden&&schoolImg?.getAttribute('src'));
 if(divider)divider.hidden=!hasSchool;
 let schoolW=0,schoolH=0;
 if(hasSchool){
  const natW=schoolImg.naturalWidth||LOGO_HEADER.schoolMaxH,natH=schoolImg.naturalHeight||LOGO_HEADER.schoolMaxH;
  const ratio=natW/Math.max(1,natH);
  schoolH=LOGO_HEADER.schoolMaxH;
  schoolW=Math.min(LOGO_HEADER.schoolMaxW,schoolH*ratio);
  // Reserve room for Taasiyeda + chrome so a wide school logo shrinks instead of overflowing the title.
  const chrome=LOGO_HEADER.padLeft+LOGO_HEADER.padRight+LOGO_HEADER.taasi+LOGO_HEADER.gap+LOGO_HEADER.divider+LOGO_HEADER.gap;
  const allowed=Math.max(36,maxWidth-chrome);
  if(schoolW>allowed){schoolW=allowed;schoolH=Math.min(LOGO_HEADER.schoolMaxH,schoolW/Math.max(ratio,0.01));}
  Object.assign(schoolBox.style,{width:Math.round(schoolW)+'px',height:Math.round(schoolH)+'px',display:''});
 }else if(schoolBox){
  schoolBox.style.width='';schoolBox.style.height='';
 }
 const contentW=LOGO_HEADER.padLeft+LOGO_HEADER.padRight+LOGO_HEADER.taasi+(hasSchool?LOGO_HEADER.gap+LOGO_HEADER.divider+LOGO_HEADER.gap+Math.round(schoolW):0);
 const width=Math.min(maxWidth,Math.max(76,contentW));
 area.style.width=width+'px';
 area.style.height=LOGO_HEADER.height+'px';
 updateLogoHeaderSvg(width,LOGO_HEADER.height);
}
// Title at mid-logo; names stay one line above content; body reflows into the freed space.
function layoutPosterHeader(){
 const poster=G('poster'),title=G('poster-project'),desc=G('short-desc-box'),heading=G('solution-description-heading'),names=G('poster-students'),hdr=G('p-hdr'),logo=G('logo-box');
 if(!poster.offsetWidth)return;
 layoutLogoHeader();
 if(posterProfile.headerMode==='compact-legacy'){
  title.style.position='relative';title.style.top='-19px';title.style.height='0px';title.style.height=Math.min(70,title.scrollHeight)+'px';
  // Compact templates retain their fixed CSS layout; move the visible subtitle with the title.
  if(desc && getComputedStyle(desc).display!=='none' && !desc.hidden){desc.style.transform='translateY(-19px)';}
  measureGlow('title');
  names.style.height='0px';names.style.height=Math.min(48,names.scrollHeight)+'px';
  return;
 }
 const fitField=field=>{field.style.height='0px';const height=field.scrollHeight;field.style.height=height+'px';return height;};
 const titleHeight=fitField(title),namesHeight=fitField(names);
 const scale=poster.getBoundingClientRect().width/poster.offsetWidth||1;
 const descHeight=Math.ceil(+(heading.firstElementChild.getBoundingClientRect().height/scale).toFixed(3))+4;
 const lineGap=18,preferredContentGap=lineGap*2,tightGap=4,barHeight=34,namesBoxHeight=namesHeight+8;
 const sloganTop=LAYOUT['c-slogan'].top,contentBottom=sloganTop-lineGap;
 const baseContentTop=Math.min(LAYOUT['c-problem'].top,LAYOUT['c-solution'].top),minSpan=contentBottom-baseContentTop;
 const posterRect=poster.getBoundingClientRect(),logoRect=logo.getBoundingClientRect();
 const logoMidY=(logoRect.top+logoRect.height/2-posterRect.top)/scale;
 const cascade=(titleTop,contentGap)=>({
  titleTop,
  descTop:titleTop+titleHeight+tightGap,
  barTop:titleTop+titleHeight+tightGap+descHeight+lineGap,
  namesTop:titleTop+titleHeight+tightGap+descHeight+lineGap+barHeight+tightGap,
  contentTop:titleTop+titleHeight+tightGap+descHeight+lineGap+barHeight+tightGap+namesBoxHeight+contentGap,
  contentGap
 });
 let packed=cascade(logoMidY,preferredContentGap);
 if(contentBottom-packed.contentTop<minSpan){
  // Keep the body at its minimum span and pack the header above it.
  let contentTop=contentBottom-minSpan,contentGap=preferredContentGap;
  let namesTop=contentTop-contentGap-namesBoxHeight;
  let barTop=namesTop-tightGap-barHeight;
  let descTop=barTop-lineGap-descHeight;
  let titleTop=descTop-tightGap-titleHeight;
  if(titleTop<0){
   contentGap=lineGap;
   namesTop=contentTop-contentGap-namesBoxHeight;
   barTop=namesTop-tightGap-barHeight;
   descTop=barTop-lineGap-descHeight;
   titleTop=descTop-tightGap-titleHeight;
  }
  if(titleTop<0) packed=cascade(0,lineGap);
  else packed={titleTop,descTop,barTop,namesTop,contentTop,contentGap};
 }
 const {titleTop,descTop,barTop,namesTop,contentTop}=packed;
 // Raise only title and description by 5 mm at A4 scale; keep the original body geometry.
 const headerLift=Math.min(19,Math.max(0,titleTop-4));
 // The header host stays in place so the approved logo coordinates do too.
 Object.assign(title.style,{position:'absolute',top:(titleTop-headerLift-hdr.offsetTop)+'px'});
 Object.assign(desc.style,{top:(descTop-headerLift)+'px',height:descHeight+'px'});
 Object.assign(G('p-bar').style,{top:barTop+'px',height:barHeight+'px'});
 Object.assign(G('p-names').style,{top:namesTop+'px',height:namesBoxHeight+'px'});
 reflowPosterBody(contentTop,contentBottom);
 measureGlow('title');
}
function fitSolutionDescription(){G('solution-description-heading').style.fontSize='13px';layoutPosterHeader();measureGlow('desc')}
function updateSolutionDescription(){const label=solutionTypeLabel();G('poster-solution-type').textContent=label?label+': ':'';G('poster-solution-description').textContent=posterProfile.fixedSubtitle?editorText(posterProfile.fixedSubtitle):(G('short-desc').value||'');fitSolutionDescription()}
function updateSolutionTypeHeading(){updateSolutionDescription();updatePosterImageLayout()}
function renderSolutionTypeCard(list){
 const card=document.createElement('div');card.className='edit-card';
 const label=document.createElement('label');label.htmlFor='panel-solution-type';label.textContent=editorText(FILL_FIELDS.find(field => field.kind === 'select').label);
 const select=document.createElement('select');select.id='panel-solution-type';
 for(const [value,text] of [['','בחרו סוג פתרון'],...SOLUTION_TYPES]){const option=document.createElement('option');option.value=value;option.textContent=editorText(text);select.append(option)}
 select.value=G('solution-type').value;select.disabled=Boolean(cloudEditor?.readOnly);
 select.addEventListener('change',()=>{G('solution-type').value=select.value;updateSolutionTypeHeading();scheduleAutosave()});
 card.append(label,select);list.append(card);updateSolutionTypeHeading();
}
function localizedHint(hint) {
  if (typeof hint === 'string') return editorText(hint);
  return BG_ARABIC() ? hint.ar || editorText(hint.he || '') : hint.he || hint.ar || '';
}
function renderFillPanel(){for(const id of ['poster-school','poster-class'])syncPanelField(id);const list=G('fill-list');if(!list)return;list.innerHTML='';const fillGroups=posterProfile.fillGroups;let group=null,groupEnd=null;FILL_FIELDS.forEach(f=>{if(['poster-class','poster-school'].includes(f.id))return;if(fillGroups[f.id]){const [heading,end]=fillGroups[f.id];group=document.createElement('section');group.className='fill-question-group';if(f.id==='solution-type')group.classList.add('fill-solution-group');const title=document.createElement('h3');title.className='fill-question-heading';title.textContent=editorText(heading);group.append(title);list.append(group);groupEnd=end;}const parent=group||list;const src=G(f.id);if(!src)return;if(f.kind==='select'){renderSolutionTypeCard(parent);return}const max=parseInt(src.dataset.max||src.getAttribute('maxlength')||0,10),card=document.createElement('div');card.className='edit-card';const isInput=f.kind==='input',fieldHtml=isInput?`<input id="panel-${f.id}" type="text" ${max?`maxlength="${max}"`:''} value="${esc(src.value||'')}">`:`<textarea id="panel-${f.id}" rows="${f.rows||2}" ${max?`maxlength="${max}"`:''}>${esc(src.value||'')}</textarea>`;card.innerHTML=`<label for="panel-${f.id}">${esc(editorText(f.label))}</label>${f.hint?`<small id="panel-hint-${f.id}">${esc(localizedHint(f.hint))}</small>`:''}${fieldHtml}<small id="panel-counter-${f.id}" class="panel-counter" dir="ltr">${esc(panelCounterText(src))}</small>`;parent.appendChild(card);if(f.id==='poster-project')card.classList.add('fill-project');if(f.id==='poster-class')card.classList.add('fill-identity-start');if(f.id==='problem')card.classList.add('fill-problem-start');if(f.id===groupEnd){group=null;groupEnd=null;}const panelField=G('panel-'+f.id);panelField.setAttribute('aria-describedby', (f.hint?'panel-hint-'+f.id+' ':'')+'panel-counter-'+f.id);panelField.readOnly=Boolean(cloudEditor?.readOnly);panelField.addEventListener('input',()=>{src.value=panelField.value;if(f.id==='short-desc')updateSolutionDescription();if(src.classList.contains('limited'))updateCounterFor(src);if(f.combine)updateCombinedField(f.combine);if(src.id==='poster-class'||src.id==='poster-school')autoWidth(src);if(src.id==='poster-students')syncNamesToPanel();updatePanelCounter(src.id)});if(f.combine)updateCombinedField(f.combine);updatePanelCounter(f.id);if(!isInput){const compact=Boolean(posterProfile.captionField);const fit=()=>{if(compact){const min=max<=60?40:52;panelField.style.height='0px';panelField.style.height=Math.max(min,panelField.scrollHeight+2)+'px'}else{panelField.style.height='auto';panelField.style.height=Math.max(54,panelField.scrollHeight+2)+'px'}};panelField._fit=fit;panelField.addEventListener('input',fit);fit()}});const images=document.createElement('div');images.className='edit-card poster-image-question';const imageLabel=document.createElement('label');imageLabel.textContent=editorText(posterProfile.imageQuestion||'תמונות המוצר – הדמיות דיגיטליות של הפתרון המתוכנן.');images.append(imageLabel);for(const [id,label] of ['img-main-file','img-1-file','img-2-file'].slice(0,posterProfile.imageLabels?.length ?? 3).map((id,i)=>[id,posterProfile.imageLabels?.[i]??['תמונה ראשית','תמונה נוספת 1','תמונה נוספת 2'][i]])){const button=document.createElement('button');button.type='button';button.className='pb';button.textContent=editorText(label);button.addEventListener('click',()=>G(id).click());if(posterProfile.captionField){button.dataset.imageInput=id;const mark=document.createElement('span');mark.className='poster-image-check';mark.textContent='✓';mark.setAttribute('aria-hidden','true');button.append(mark)}images.append(button)}if(!posterProfile.captionField&&cloudEditor&&!cloudEditor.readOnly&&posterProfile.modules?.prompt){const visual=document.createElement('button');visual.type='button';visual.className='pb sec';visual.id='poster-visualization';visual.textContent=editorText('הכנת הדמיות');visual.addEventListener('click',()=>window.posterOpenPrompt?.());images.append(visual)}list.append(images);refreshPosterImageChecks();}
function refreshPosterImageChecks(){if(!posterProfile.captionField)return;for(const btn of qs('[data-image-input]')){const img=G(btn.dataset.imageInput.replace(/-file$/,''));const filled=Boolean(img?.getAttribute('src')&&img.classList.contains('show'));btn.classList.toggle('has-image',filled);btn.title=filled?(BG_ARABIC()?'الصورة موجودة – انقروا لتغييرها':'תמונה קיימת – לחצו להחלפה'):'';}}
function updateCounterFor(el){if(el.id===posterProfile.captionField?.id)updateOrganismCaption();if(posterProfile.captionField&&el.closest('#poster .box'))fitElementaryAnswers();const max=parseInt(el.dataset.max||el.getAttribute('maxlength')||0,10);if(!max)return;qs(`.counter[data-for="${el.id}"]`).forEach(c=>{c.textContent=`${el.value.length}/${max}`;c.classList.toggle('full',el.value.length>=max);c.classList.toggle('good',el.value.length>0&&el.value.length<max)});if(el.id==='poster-project'){layoutPosterHeader();measureGlow('title');}if(el.id==='short-desc')updateSolutionDescription();if(el.id==='slogan')updateSlogan();syncPanelField(el.id)}function bindLimits(){qs('.limited').forEach(el=>{el.addEventListener('input',()=>updateCounterFor(el));updateCounterFor(el)});['poster-class','poster-school','poster-students'].forEach(id=>{const el=G(id);if(el)el.addEventListener('input',()=>{syncPanelField(id);if(id==='poster-students')syncNamesToPanel()})})}
const GLOW_KINDS=['title','desc','slogan','logo'];
const GLOW_HOSTS={title:'p-hdr',desc:'short-desc-box',slogan:'slogan-output'};
const isAiPosterTemplate=()=>posterProfile.posterTemplate==='artificial-intelligence'||posterProfile.program==='artificial-intelligence';
const activeGlowKinds=()=>isAiPosterTemplate()?GLOW_KINDS.filter(kind=>kind!=='slogan'):GLOW_KINDS;
let glowState={title:'none',logo:'none',desc:'none',slogan:'none'};
let glowIntensity={title:100,logo:100,desc:100,slogan:100};
let glowControls=null,posterTypography=null;
window.addEventListener('poster:language-changed',()=>glowControls?.refresh());
function initDesignPanels(){
 const glowMount=G('design-glow-mount'),typeMount=G('design-typography-mount');
 if(glowMount&&window.PosterGlowControls){
  glowControls=PosterGlowControls.mount(glowMount,{kinds:activeGlowKinds().filter(kind=>kind==='logo'||(G(GLOW_HOSTS[kind])&&!G(GLOW_HOSTS[kind]).hidden)),getMode:kind=>glowState[kind]||'none',getIntensity:kind=>glowIntensity[kind],
   setMode:setGlow,setIntensity:setGlowIntensity});
  G('logo-frame-show')?.addEventListener('change',()=>glowControls.refresh());
 }
 if(typeMount&&window.PosterTypography&&window.PosterFonts){
  posterTypography=PosterTypography.create({container:typeMount,
   onChange:()=>scheduleAutosave(),
   onLayout:()=>{try{layoutPosterHeader();fitElementaryAnswers();refreshContentGlows()}catch{}}});
  window.posterTypography=posterTypography;
 }
}
async function ensurePosterFontsForPrint(){
 let ok=true;
 try{if(posterTypography)ok=await posterTypography.ready()}catch{ok=false}
 try{await document.fonts.ready}catch{}
 return ok;
}
function updateGlowButtons(){}
function measureGlow(kind){
 const host=GLOW_HOSTS[kind]?G(GLOW_HOSTS[kind]):G('school-logo-box').hidden?G('logo-box'):G('school-logo-box');
 if(!host?.offsetWidth||!host.offsetHeight)return;
 const hostRect=host.getBoundingClientRect(),scale=hostRect.width/host.offsetWidth||1;
 let x=host.offsetWidth/2,y=host.offsetHeight/2,w=0,ht=0;
 if(kind==='title'){
  const field=G('poster-project'),value=field.value.trim()||field.placeholder;
  const style=getComputedStyle(field),ctx=document.createElement('canvas').getContext('2d');
  ctx.font=field.value.trim()?style.font:getComputedStyle(field,'::placeholder').font;
  const metric=ctx.measureText(value);const rect=field.getBoundingClientRect();
  w=Math.min(rect.width/scale,metric.width);ht=field.offsetHeight;
  x=(rect.left+rect.width/2-hostRect.left)/scale;y=(rect.top+rect.height/2-hostRect.top)/scale;
 }else if(kind==='desc'||kind==='slogan'){
  const content=(kind==='desc'?G('solution-description-heading'):host).firstElementChild,range=document.createRange();
  range.selectNodeContents(content);
  const rect=range.getBoundingClientRect();
  if(rect.width&&rect.height){w=rect.width/scale;ht=rect.height/scale;x=(rect.left+rect.width/2-hostRect.left)/scale;y=(rect.top+rect.height/2-hostRect.top)/scale;}
 }else{
  const image=host.querySelector('img');
  if(image?.naturalWidth&&image.naturalHeight){
   const rect=image.getBoundingClientRect(),ratio=Math.min(rect.width/scale/image.naturalWidth,rect.height/scale/image.naturalHeight);
   w=image.naturalWidth*ratio;ht=image.naturalHeight*ratio;x=(rect.left+rect.width/2-hostRect.left)/scale;y=(rect.top+rect.height/2-hostRect.top)/scale;
  }
 }
 const pad=kind==='logo'?10:kind==='title'?14:9;
 host.style.setProperty('--glow-x',x+'px');host.style.setProperty('--glow-y',y+'px');
 host.style.setProperty('--glow-w',w?Math.min(host.offsetWidth,w+pad*2)+'px':'0px');
 host.style.setProperty('--glow-h',ht?ht+pad+'px':'0px');
 host.classList.toggle('glow-empty',!w||!ht);
}
function refreshContentGlows(){activeGlowKinds().forEach(measureGlow)}
function clearAiSloganBacking(){
 const slogan=G('slogan-output');
 if(!slogan)return;
 slogan.classList.remove('glow-light','glow-dark','glow-empty');
 slogan.dataset.glowMode='none';
 slogan.style.setProperty('--glow-strength','0');
 for(const property of ['--glow-boost','--glow-x','--glow-y','--glow-w','--glow-h'])slogan.style.removeProperty(property);
 for(const node of [slogan,slogan.firstElementChild].filter(Boolean)){
  node.style.setProperty('background','transparent','important');
  node.style.setProperty('box-shadow','none','important');
  node.style.setProperty('filter','none','important');
  node.style.setProperty('text-shadow','none','important');
 }
}
function applyGlow(kind){
 if(kind==='slogan'&&isAiPosterTemplate()){
  clearAiSloganBacking();
  return;
 }
 let mode=glowState[kind]||'none';
 // Frame already provides contrast; skip logo glow while the tech plate is visible.
 if(kind==='logo'&&logoHeaderSettings().show)mode='none';
 const strength=PosterGlowControls.strength(mode,glowIntensity[kind]);
 const hosts=kind==='logo'?[G('logo-box'),G('school-logo-box')]:[G(GLOW_HOSTS[kind])];
 for(const el of hosts){if(!el)continue;el.classList.remove('glow-light','glow-dark');el.dataset.glowMode=mode;el.style.setProperty('--glow-strength',String(mode==='none'?0:strength));el.style.setProperty('--glow-boost',String(PosterGlowControls.boost(mode,glowIntensity[kind])));if(strength>0)el.classList.add('glow-'+mode);}
 measureGlow(kind);
}
function setGlow(kind,mode){
 if(kind==='slogan'&&isAiPosterTemplate())mode='none';
 if(kind==='logo'&&mode!=='none'&&logoHeaderSettings().show&&G('logo-frame-show')){
  G('logo-frame-show').value='off';layoutLogoHeader();
 }
 glowState[kind]=mode;applyGlow(kind);scheduleAutosave()
}
function setGlowIntensity(kind,value){glowIntensity[kind]=PosterGlowControls.clampIntensity(value,100,PosterGlowControls.maxIntensity(kind));applyGlow(kind);scheduleAutosave()}
function applyAllGlow(){activeGlowKinds().forEach(applyGlow);if(isAiPosterTemplate())applyGlow('slogan')}
function boxOpacityActual(){return Math.round(30+.7*Number(G('box-opacity')?.value??68.5714285714286));}
function applyDesign(){const bg=G('bg-color').value,border=G('border-color').value,border2=posterProfile.theme.secondaryBorder,qc=G('q-color').value,tc=G('t-color').value,op=boxOpacityActual();G('poster').style.setProperty('--arrow-color',G('arrow-color').value);G('poster').style.setProperty('--poster-bg',bg);G('poster').style.setProperty('--border',border);G('poster').style.setProperty('--border-2',border2);G('poster').style.setProperty('--project-color',G('project-color').value);G('poster').style.setProperty('--description-color',G('description-color').value);if(G('organism-caption-color'))G('poster').style.setProperty('--organism-caption-color',G('organism-caption-color').value);G('poster').style.setProperty('--slogan-color',G('slogan-color').value);G('poster').style.setProperty('--title',qc);G('poster').style.setProperty('--text',tc);G('poster').style.setProperty('--accent',border);G('poster').style.setProperty('--box-bg',`rgba(${posterProfile.theme.boxRgb||'8,18,44'},${parseInt(op,10)/100})`);G('poster').style.setProperty('--ai-tool-card-bg',G('ai-tool-bg-color')?.value||'#eef4ff');qs('#poster .box,#poster .image-box').forEach(e=>e.style.borderColor=border);qs('#p-bar,#p-names').forEach(e=>e.style.border=`1px solid ${border}`);qs('#p-bar .bar-div').forEach(e=>e.style.background=`linear-gradient(180deg,rgba(88,231,255,.15),${border},rgba(179,102,255,.75))`);G('box-op-v').textContent=Math.round(Number(G('box-opacity').value))+'%';G('poster-project').style.fontSize=SZ.h+'px';const compact='#c-feedback,#c-improvement,#c-value';qs('.bq').forEach(e=>e.style.fontSize=(e.closest(compact)?13:SZ.q)+'px');qs('.box textarea,.box input[type=text],.numbered-answer').forEach(e=>e.style.fontSize=(e.closest(compact)?11:SZ.t)+'px');qs('#poster-class,#poster-school').forEach(e=>e.style.fontSize='13px');G('poster-students').style.fontSize='12px';fitSolutionDescription();qs('#p-bar label,#p-bar input').forEach(e=>e.style.color=tc);G('poster-students').style.color=tc;fitSlogan();if(!logoHeaderStrokeManual&&G('logo-frame-stroke'))G('logo-frame-stroke').value=border;layoutLogoHeader();applyGlow('logo')}
function wireDesign(){G('organism-caption-color')?.addEventListener('input',applyDesign);['border-color','project-color','description-color','q-color','t-color','slogan-color','arrow-color','box-opacity','ai-tool-bg-color'].forEach(id=>G(id)?.addEventListener('input',applyDesign));['logo-frame-show','logo-frame-ornament'].forEach(id=>G(id)?.addEventListener('change',()=>{if(id==='logo-frame-show'&&G('logo-frame-show').value==='on'&&glowState.logo!=='none'){glowState.logo='none'}applyDesign();scheduleAutosave()}));G('logo-frame-color')?.addEventListener('input',()=>{applyDesign();scheduleAutosave()});G('logo-frame-stroke')?.addEventListener('input',()=>{logoHeaderStrokeManual=true;applyDesign();scheduleAutosave()});G('logo-frame-opacity')?.addEventListener('input',()=>{applyDesign();scheduleAutosave()})}const pendingImageReads=new Set();function loadImg(inp,imgId,phId){if(!inp.files?.[0])return;const ownsRead=PosterWorkspace.current();PosterWorkspace.imageNotice("reading");const pending=new Promise((resolve,reject)=>{const r=new FileReader();r.onload=e=>{if(!ownsRead()){resolve();return}const img=G(imgId);img.src=e.target.result;img.classList.add('show');G(phId).style.display='none';PosterWorkspace.imageNotice('ready');refreshPosterImageChecks();scheduleAutosave();resolve()};r.onerror=()=>{if(ownsRead())PosterWorkspace.imageNotice('error');reject(r.error)};r.readAsDataURL(inp.files[0])});pendingImageReads.add(pending);pending.finally(()=>pendingImageReads.delete(pending)).catch(()=>{})}function autoWidth(inp){const m=document.createElement('span');m.style.cssText='position:fixed;visibility:hidden;white-space:pre;font:'+getComputedStyle(inp).font;m.textContent=inp.value||inp.placeholder||'x';document.body.appendChild(m);inp.style.width=Math.max(38,Math.min(220,m.offsetWidth+8))+'px';m.remove()}
function setParts(n,names=[],skipSync=false){n=Math.max(1,parseInt(n)||1);const count=G('pc-cnt');window.PosterDraftFields.participantRows(count,n);count.value=String(n);const wrap=G('pcf');const previous=qs('.prow input',wrap).map(input=>input.value);wrap.replaceChildren();const vals=names.length?names:previous;for(let i=1;i<=n;i++){const row=document.createElement('div');row.className='prow';row.innerHTML=`<span>${BG_ARABIC()?'ط':'ת'}${i}</span><input type="text" placeholder="${editorText('שם')}" value="${esc(vals[i-1]||'')}">`;row.querySelector('input').addEventListener('input',syncNames);wrap.appendChild(row)}if(!skipSync){syncNames();scheduleAutosave()}}function syncNames(){const text=qs('.prow input').map(i=>i.value.trim()).filter(Boolean).join(', ');G('poster-students').value=text;layoutPosterHeader()}function syncNamesToPanel(){const names=G('poster-students').value.split(/[,،;\n]+/).map(s=>s.trim()).filter(Boolean);setParts(Math.max(1,names.length||1),names.length?names:[''],true);layoutPosterHeader()}function clearPoster(){if(cloudEditor?.readOnly)return;if(!confirm(editorText('לנקות את כל התוכן?')))return;for(const id of ['poster-school','poster-class'])identityDefaults?.edit(id);rosterEdited=true;qs('#wrap input[type=text], #wrap textarea, #sp input[type=text], #sp textarea').forEach(el=>{if(el.id!=='poster-students'&&!el.readOnly)el.value=''});G('solution-type').value='';updateSolutionTypeHeading();G('poster-students').value='';qs('#poster img:not(#approved-bg-image)').forEach(img=>{if(img.id==='logo-img'){img.src=posterProfile.brand.logo;img.style.display='block'}else{img.removeAttribute('src');img.classList.remove('show')}});qs('.iph').forEach(ph=>ph.style.display='flex');G('logo-txt').style.display='none';setParts(1,[]);updateAllCombinedFields();renderFillPanel();if(cloudEditor){scheduleAutosave();return}clearTimeout(autosaveTimer);draftDirty=false;queueLocalWrite(()=>posterDrafts.remove(localPosterId)).catch(error=>console.warn('Poster draft could not be cleared',error))}
for(const id of ['poster-school','poster-class']){const panel=G('panel-'+id);if(panel)panel.addEventListener('input',()=>{G(id).value=panel.value;autoWidth(G(id));layoutPosterHeader();scheduleAutosave();});}
captureEditorLanguage();setParts(1);bindLimits();wireDesign();initDesignPanels();applyDesign();applyAllGlow();updateAllCombinedFields();renderFillPanel();wireAutosave();window.addEventListener('resize',()=>{positionFlowArrows();fitPreview()});window.addEventListener('beforeprint',()=>{if(G('poster'))G('poster').style.zoom='1';fitSolutionDescription();fitSlogan();fitElementaryAnswers();refreshContentGlows()});document.fonts?.ready.then(()=>{fitSolutionDescription();fitSlogan();fitElementaryAnswers();refreshContentGlows()});G('logo-img').addEventListener('load',()=>{layoutLogoHeader();measureGlow('logo');layoutPosterHeader()});G('school-logo-img').addEventListener('load',()=>{layoutLogoHeader();measureGlow('logo');layoutPosterHeader()});window.addEventListener('afterprint',()=>{if(printTitleBackup){document.title=printTitleBackup;printTitleBackup=''}fitPreview()});if(window.ResizeObserver){const ro=new ResizeObserver(()=>layoutLogoHeader());const area=G('logo-header');if(area)ro.observe(area)}applyLayout();layoutLogoHeader();autoWidth(G('poster-class'));autoWidth(G('poster-school'));fitPreview();
applyEditorLanguage();
window.addEventListener('poster:language-changed', applyEditorLanguage);
// Account for a wrapping toolbar on small laptop screens and after switching languages.
function updateEditorToolbarHeight(){
  const height=G('toolbar').offsetHeight;
  if(height>0)document.documentElement.style.setProperty('--editor-toolbar-height',height+'px');
}
if(typeof ResizeObserver!=='undefined')new ResizeObserver(updateEditorToolbarHeight).observe(G('toolbar'));
window.addEventListener('resize',updateEditorToolbarHeight);
updateEditorToolbarHeight();
const blankPoster = collectDraft();
window.posterEditor = {
  async open({ id = null, draft, save, readOnly = false, defaults = null, ownsLoad } = {}) {
    if (!ownsLoad) {
      return PosterWorkspace.load(current => this.open({ id, draft, save, readOnly, defaults, ownsLoad: current }));
    }
    if (!ownsLoad()) return;
    pendingImageReads.clear();
    PosterWorkspace.clearArtwork();
    document.body.classList.remove('poster-access-mode');
    identityDefaults = window.PosterDraftFields.identity(defaults, draft);
    rosterEdited = Boolean(draft?.rosterEdited);
    researchTransfer = draft?.researchTransfer ? structuredClone(draft.researchTransfer) : undefined;
    clearTimeout(autosaveTimer);
    draftDirty = false;
    localPosterId = id;
    cloudEditor = save || readOnly ? { save, readOnly } : null;
    const elements = [G('toolbar'), G('sp'), G('wrap')];
    elements.forEach(element => {
      element.inert = true;
      element.hidden = false;
    });
    G('poster-access').hidden = true;
    try {
      await applyDraft({
        ...blankPoster,
        ...draft,
        values: { ...draft?.values, ...Object.fromEntries(Object.keys(blankPoster.values)
          .map(key => [key, draft?.values?.[key] ?? blankPoster.values[key]])) },
        design: { ...blankPoster.design, ...draft?.design, projectColor: draft?.design?.projectColor ?? draft?.design?.qColor ?? blankPoster.design.projectColor, bgVersion: draft?.design?.bgVersion ?? (draft?.design?.bgId ? approvedBackgrounds.find(e=>e.id===draft.design.bgId)?.legacyVersion : blankPoster.design.bgVersion) },
        images: draft?.images ?? blankPoster.images,
        participants: draft?.participants ?? [],
      }, { ownsLoad });
    } finally {
      if (ownsLoad()) elements.forEach(element => { element.inert = false; });
    }
    if (!ownsLoad()) return;
    // The viewing and printing controls sit outside the noninteractive poster.
    G('poster').inert = readOnly;
    G('sp').inert = readOnly;
    G('sp').hidden = readOnly;
    G('toolbar').querySelector('.tb-acts').classList.toggle('poster-read-only', readOnly);
    for (const field of ['poster-school', 'poster-class']) {
      G(field).readOnly = readOnly;
      const panelField = G('panel-' + field);
      if (panelField) panelField.readOnly = readOnly;
    }
    document.body.classList.toggle('panel-open', !readOnly);
    restoringDraft = false;
    if (id === null) await offerRestoreDraft(ownsLoad);
    if (ownsLoad()) {
      PosterWorkspace.updateStep(document.querySelector('.sptab.active')?.dataset.tab);
      fitPreview();
    }
  },
  async close({ flush = true } = {}) {
    const ownsClose = PosterWorkspace.current();
    if (flush) await this.flush();
    if (!ownsClose()) return;
    PosterWorkspace.cancel();
    clearTimeout(autosaveTimer);
    draftDirty = false;
    pendingImageReads.clear();
    savedPosterLogo = '';
    uploadedBackground = '';
    PosterWorkspace.clearArtwork();
    restoringDraft = true;
    cloudEditor = null;
    identityDefaults = null;
    [G('sp'), G('wrap')].forEach(element => { element.hidden = true; });
    G('poster-background-gallery').replaceChildren();
    G('approved-bg-image').removeAttribute('src');
    backgroundReady = Promise.resolve(false);
    G('toolbar').hidden=false;document.body.classList.add('poster-access-mode');
    G('toolbar').querySelector('.poster-cloud-toolbar').replaceChildren();
    G('poster-access').hidden = false;
  },
  save: saveDraft,
  async flush() {
    if (cloudEditor?.readOnly) return true;
    const ownsSave = PosterWorkspace.current();
    await Promise.all([...pendingImageReads]);
    if (!ownsSave()) return false;
    await saveDraft();
    return ownsSave() && !draftDirty;
  },
  async schoolLogo(source) {
    const ownsLogo = PosterWorkspace.current();
    source = savedPosterLogo || source;
    const image=G('school-logo-img'),box=G('school-logo-box');
    box.hidden=true;image.removeAttribute('src');
    if (source) {
      image.src = source;
      try {
        await image.decode();
      } catch (error) {
        if (ownsLogo() && image.getAttribute('src') === source) throw error;
        return;
      }
      if (!ownsLogo() || image.getAttribute('src') !== source) return;
      box.hidden = false;
    }
    layoutLogoHeader();applyGlow('logo');layoutPosterHeader();
  },
  markChanged: scheduleAutosave,
  hasUnsavedChanges: () => draftDirty || pendingImageReads.size > 0,
};

(() => {
  const btn = document.getElementById('backToTop');
  if (!btn) return;

  const placeAboveBottomBar = () => {
    const bars = [...document.querySelectorAll('.actions, .bar')];
    const fixedBar = bars.find(el => getComputedStyle(el).position === 'fixed' && el.getBoundingClientRect().bottom >= window.innerHeight - 3);
    btn.style.bottom = fixedBar ? (fixedBar.getBoundingClientRect().height + 12) + 'px' : '18px';
  };

  // On desktop widths the poster pane (#wrap) scrolls on its own; narrow screens scroll the page.
  const scrolled = () => window.PosterPreviewScale ? window.PosterPreviewScale.scrollTop() : window.scrollY;
  const update = () => {
    btn.classList.toggle('is-visible', scrolled() > 260);
  };

  btn.addEventListener('click', () => window.PosterPreviewScale ? window.PosterPreviewScale.scrollToTop() : window.scrollTo({ top: 0, behavior: 'smooth' }));
  window.addEventListener('scroll', update, { passive: true });
  document.getElementById('wrap')?.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', placeAboveBottomBar);
  placeAboveBottomBar();
  update();
})();
