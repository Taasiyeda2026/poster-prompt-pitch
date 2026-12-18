import { loadProgramProfile } from './program-profile.js';
import { applyCourseUiTheme, parseAppRoute, serviceWorkerScope, serviceWorkerUrl } from './base-path.js';
import { MODULE_LABELS, enabledModules, modulePath } from '../modules/contract.js';

const status = document.getElementById('pilot-status');

async function readJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Missing configuration: ' + path);
  return response.json();
}

function element(tag, properties = {}) {
  return Object.assign(document.createElement(tag), properties);
}

function createAnswer(field, hidden = false) {
  const answer = element('textarea', {
    id: field.id,
    placeholder: field.placeholder,
    className: 'limited',
    hidden,
  });
  answer.setAttribute('aria-label', field.accessibleLabel);
  answer.dataset.label = field.accessibleLabel;
  applyLimit(answer, field.maxLength);
  return answer;
}

function applyLimit(control, limit) {
  if (limit == null) {
    control.removeAttribute('maxlength');
    delete control.dataset.max;
  } else {
    control.maxLength = limit;
    control.dataset.max = limit;
  }
}

function mountBoxes(profile) {
  const poster = document.getElementById('poster');
  const sources = element('div', { className: 'split-sources' });
  sources.setAttribute('aria-hidden', 'true');
  poster.after(sources);

  for (const box of profile.boxes.filter(item => 'heading' in item)) {
    const fields = profile.questions.filter(field => field.bindTo === box.id);
    const group = profile.answerGroups.find(item => item.boxId === box.id);
    const section = element('div', { id: box.id, className: 'box' });
    const inner = element('div', { className: 'bi' });
    const title = element('div', { className: 'bq' });
    if (box.heading) title.append(element('span', { textContent: box.heading }));
    const limit = group ? group.maxLength : fields[0].maxLength;
    if (limit && !profile.captionField) {
      const counter = element('small', { className: 'counter', textContent: '0/' + limit });
      counter.dataset.for = group ? box.id.slice(2) : fields[0].id;
      title.append(counter);
    }
    if (box.heading || !profile.captionField) inner.append(title);
    if (group) {
      const answer = element('div', { id: box.id.slice(2), className: 'numbered-answer empty' });
      answer.dataset.max = group.maxLength;
      if (group.renderAs === 'tool-pairs') {
        answer.classList.add('ai-tool-pairs');
        for (let index = 0; index < group.fields.length; index += 2) {
          const card = element('div', { className: 'ai-tool-card', hidden: true });
          for (const [partIndex, id] of group.fields.slice(index, index + 2).entries()) {
            const role = partIndex === 0 ? 'ai-tool-name' : 'ai-tool-usage';
            card.append(element('span', { id: id + '-out', className: role }));
            sources.append(createAnswer(fields.find(field => field.id === id)));
          }
          answer.append(card);
        }
      } else for (const [index, id] of group.fields.entries()) {
        const line = element('div', { className: 'na-line' });
        line.append(element('b', { textContent: (index + 1) + '.' }),
          element('span', { id: id + '-out', textContent: group.placeholders[index] }));
        answer.append(line);
        sources.append(createAnswer(fields.find(field => field.id === id)));
      }
      inner.append(answer);
    } else {
      const field = fields[0];
      if (field.id === 'slogan') {
        const output = element('div', { id: 'slogan-output' });
        output.dataset.glowMode = 'none';
        output.append(element('span', { dir: 'auto' }));
        inner.append(output);
      }
      inner.append(createAnswer(field, field.id === 'slogan'));
    }
    section.append(inner);
    poster.append(section);
  }
  if (profile.captionField) {
    const field = profile.questions.find(item => item.id === profile.captionField.id);
    sources.append(createAnswer(field));
    // All printable counters are suppressed for the elementary redesign.
    poster.querySelectorAll('.counter').forEach(counter => counter.hidden = true);
  }
  for (const field of profile.questions.filter(item => item.id === item.bindTo)) {
    const control = document.getElementById(field.id);
    control.setAttribute('aria-label', field.accessibleLabel);
    control.dataset.label = field.accessibleLabel;
    if (field.placeholder) control.placeholder = field.placeholder;
    if (field.kind !== 'productType') applyLimit(control, field.maxLength);
  }
}

function mountModuleLinks(program, profile) {
  const preferred = profile.studentWorkspace?.modules
    || enabledModules(profile).filter(id => id !== 'presentation' || program === 'premium');
  const others = preferred.filter(id => id !== 'poster' && profile.modules?.[id]);
  const host = document.querySelector('.tb-acts');
  if (!host) return;
  const bar = element('div', { className: 'poster-module-links' });
  const labels = { ...MODULE_LABELS, hub: { he: 'מרחב העבודה', ar: 'مساحة العمل' } };
  const links = ['hub', ...others].map(id => {
    const link = element('a', { className: 'tbb sec' });
    bar.append(link);
    return [id, link];
  });
  function localize() {
    const params = new URLSearchParams(location.search);
    const lang = params.get('lang') === 'ar' ? 'ar' : 'he';
    bar.setAttribute('aria-label', lang === 'ar' ? 'وحدات إضافية' : 'מודולים נוספים');
    for (const [id, link] of links) {
      const url = new URL(modulePath(program, id), location.origin);
      if (params.get('mode') === 'cloud') url.searchParams.set('mode', 'cloud');
      url.searchParams.set('lang', lang);
      link.href = url.pathname + url.search;
      link.textContent = labels[id]?.[lang] ?? id;
    }
  }
  host.append(bar);
  localize();
  window.addEventListener('poster:language-changed', localize);
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = element('script', { src, onload: resolve, onerror: reject });
    document.body.append(script);
  });
}

async function start() {
  const { program } = parseAppRoute();
  const registry = await readJson('programs/registry.json');
  if (!program || !Object.hasOwn(registry, program) || !registry[program].profile) {
    status.textContent = 'אין תצורת פיילוט לנתיב הזה.';
    return;
  }
  const profile = await loadProgramProfile(program, registry[program], readJson);
  if (profile.schemaVersion !== 1 || profile.program !== program || !profile.modules.poster) {
    throw new Error('Unsupported poster profile');
  }
  window.posterProfile = profile;
  document.documentElement.dataset.program = program;
  document.documentElement.dataset.posterTemplate = profile.posterTemplate ?? program;
  const aiToolBgControl = document.getElementById('ai-tool-bg-control');
  if (aiToolBgControl) aiToolBgControl.hidden = document.documentElement.dataset.posterTemplate !== 'artificial-intelligence';
  await applyCourseUiTheme(profile);
  const { brand, theme } = profile;
  document.title = brand.title;
  document.querySelector('.tb-brand strong').textContent = brand.title;
  document.querySelector('.tb-brand small').textContent = brand.subtitle;
  document.querySelector('.sph span').textContent = brand.panelTitle;
  if (brand.logo) {
    document.querySelectorAll('#logo-img, .tb-mark').forEach(image => { image.src = brand.logo; });
  }
  for (const [id, value] of Object.entries(theme || {})) {
    const input = document.getElementById(id);
    if (input) input.value = value;
  }
  mountBoxes(profile);
  if(profile.headerMode==='compact-legacy'){
    document.documentElement.dataset.posterLayout='compact-legacy';
    for(const id of ['short-desc-box','process-surface','arrow-feedback-improvement','arrow-improvement-value']){const node=document.getElementById(id);if(node)node.hidden=true;}
    for(const id of ['description-color','slogan-color','arrow-color','desc-glow-none','desc-glow-light','desc-glow-dark'])document.getElementById(id)?.closest('.fg,.fg-c,.br2')?.setAttribute('hidden','');
    for(const [i,id] of ['img-main-label','img-1-label','img-2-label'].entries()){const node=document.getElementById(id);if(node&&profile.imageLabels?.[i])node.textContent=profile.imageLabels[i];}
  }
  // Group metadata is edited in the participants tab, independent of course questions.
  const students=document.getElementById('tab-students');
  if(students){
    const previous=students.querySelector('.st');
    if(previous)previous.textContent='משתתפים';
    students.querySelector('.pn')?.remove();
    const section=document.createElement('section');
    section.setAttribute('aria-labelledby','group-details-heading');
    section.append(element('div',{className:'st',id:'group-details-heading',textContent:'פרטי הקבוצה'}));
    for(const [id,label] of [['poster-school','שם בית הספר'],['poster-class','כיתה']]){
      const box=element('div',{className:'fg'}),field=element('input',{id:'panel-'+id,type:'text'});
      box.append(element('label',{htmlFor:field.id,textContent:label}),field);section.append(box);
    }
    students.prepend(section);
  }
  if(profile.exhibitionLayout){
    document.documentElement.dataset.posterLayout='exhibition';
    const poster=document.getElementById('poster');
    document.getElementById('short-desc-box').hidden=false;
    if(profile.fixedSubtitle){
      document.getElementById('short-desc').value=profile.fixedSubtitle;
    }
    if(profile.independentImages){
      for(const id of ['image-box-1','image-box-2'].slice(0, profile.imageLabels.length - 1))poster.append(document.getElementById(id));
      document.getElementById('img-pair').hidden=true;
    }
    for(const [i,id] of ['main-image-box','image-box-1','image-box-2'].slice(0, profile.imageLabels.length).entries()){
      const item=document.getElementById(id),caption=element('div',{className:'exhibition-image-caption',textContent:profile.imageLabels[i]});
      if (profile.captionField?.imageBox === id) {
        caption.textContent = '';
        caption.dataset.captionField = profile.captionField.id;
      }
      if (!(program === 'biomimicry-elementary' && id === 'image-box-2')) item.append(caption);
      const note=item.querySelector('.iph small');if(note)note.hidden=true;
    }
    if (profile.feedbackArrow) {
      const arrow = element('div', {className:'elementary-feedback-arrow', textContent:'←'});
      arrow.setAttribute('aria-hidden','true');
      const {left,top,width,height} = profile.feedbackArrow;
      Object.assign(arrow.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
      poster.append(arrow);
    }
    for(const heading of profile.sectionHeadings??[]){
      const banner=element('div',{className:'exhibition-section-heading',textContent:heading.he});
      Object.assign(banner.style,{left:heading.left+'px',top:heading.top+'px',width:heading.width+'px',height:heading.height+'px'});
      poster.append(banner);
    }
  }
  // Color visibility follows the actual printable text, not the header mode.
  // Exhibition posters restore their subtitle after the compact header setup.
  const descriptionControl = document.getElementById('description-color');
  const descriptionRow = descriptionControl?.closest('.fg-c');
  if (descriptionRow) {
    descriptionRow.hidden = document.getElementById('short-desc-box').hidden;
    if (program === 'biomimicry-elementary') descriptionRow.querySelector('label').textContent = 'צבע תיאור המוצר';
  }
  const sloganRow = document.getElementById('slogan-color')?.closest('.fg-c');
  if (sloganRow) sloganRow.hidden = !document.getElementById('slogan-output');
  if (profile.captionField) {
    // The student's organism name is independent of generic image labels.
    const row = element('div', {className:'fg-c'});
    const input = element('input', {type:'color', id:'organism-caption-color', value:'#254f39'});
    row.append(element('label', {htmlFor:input.id, textContent:'צבע שם האורגניזם'}),input);
    document.getElementById('t-color').closest('.fg-c').after(row);
  }
  if (!profile.projectWorkspace?.enabled) mountModuleLinks(program, profile);
  await loadScript('core/drafts.js');
  for (const module of ['fonts', 'typography', 'glow-controls', 'panel-sections', 'toolbar']) await loadScript(`core/design/${module}.js`);
  await loadScript('core/preview-scale.js');
  await loadScript('core/poster-draft-fields.js');
  await loadScript('core/poster-workspace.js');
  await loadScript('core/editor.js');

  const params = new URLSearchParams(location.search);
  if (params.get('mode') === 'cloud') {
    const config = await readJson('cloud-runtime.json');
    for (const key of ['url', 'dashboardBridge']) {
      const endpoint = new URL(config[key]);
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
      if (endpoint.username || endpoint.password ||
          !(endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && loopback))) {
        throw new Error('Invalid cloud endpoint');
      }
    }
    if (typeof config.publishableKey !== 'string' || !config.publishableKey) {
      throw new Error('Missing public key');
    }
    window.posterCloudConfig = { ...config, url: config.url.replace(/\/$/, '') };
    const access = document.getElementById('poster-access');
    access.className = 'poster-access';
    document.body.classList.add('poster-access-mode');
    access.replaceChildren(
      element('h1', { id: 'poster-access-title', tabIndex: -1 }),
      element('div', { id: 'poster-access-content' }),
      element('p', { id: 'poster-access-status', role: 'status' }),
    );
    document.head.append(element('link', { rel: 'stylesheet', href: 'core/cloud/access.css' }));
    await import('./cloud/access.js');
  } else {
    await startLocal(program);
  }
  document.documentElement.dataset.ready = 'true';

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register(serviceWorkerUrl(), { scope: serviceWorkerScope() })
      .catch(error => console.warn('Static cache unavailable', error));
  }
}
async function startLocal(program) {
  const language = document.getElementById('poster-editor-language');
  const draftId = program + ':synthetic';
  const draft = await window.posterDrafts.read(draftId);
  const url = new URL(location.href);
  if (!url.searchParams.has('lang') && draft?.language === 'ar') {
    url.searchParams.set('lang', 'ar');
    history.replaceState(null, '', url);
  }
  function localizeShell() {
    const arabic = new URLSearchParams(location.search).get('lang') === 'ar';
    document.documentElement.lang = arabic ? 'ar' : 'he';
    language.textContent = arabic ? 'עברית' : 'العربية';
  }
  language.addEventListener('click', () => {
    const next = new URL(location.href);
    next.searchParams.set('lang', next.searchParams.get('lang') === 'ar' ? 'he' : 'ar');
    history.replaceState(null, '', next);
    localizeShell();
    window.dispatchEvent(new Event('poster:language-changed'));
    window.posterEditor.markChanged();
  });
  window.posterSubmit = async () => {
    window.posterEditor.markChanged();
    const saved = await window.posterEditor.flush();
    const arabic = document.documentElement.lang === 'ar';
    document.getElementById('poster-submit-status').textContent = saved
      ? (arabic ? 'حُفظت المسودة محليًا' : 'הטיוטה נשמרה בדפדפן')
      : (arabic ? 'تعذّر حفظ المسودة' : 'שמירת הטיוטה נכשלה');
  };
  localizeShell();
  await window.posterEditor.open({ id: draftId, draft });
  window.openTab('content');
  window.dispatchEvent(new Event('poster:language-changed'));

}

start().catch(error => {
  console.error(error);
  (document.getElementById('poster-access-status') ?? status).textContent = 'לא הצלחנו לטעון את עורך הפוסטר.';
});
