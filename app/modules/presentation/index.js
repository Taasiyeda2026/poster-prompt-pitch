import {
  validateContent,
  createModuleStore,
  modulePosterValues,
  labelFor,
  element,
} from '../contract.js';
import { showContentMissing } from '../shell.js';

let localState = { notes: {} };
let draftStore;

export async function validate(content) {
  return validateContent(content);
}

export async function mount(root, ctx) {
  const { program, profile, language, content } = ctx;
  draftStore = createModuleStore(program, 'presentation', ctx.cloud);
  const saved = await draftStore.read();
  localState = { notes: {}, ...(saved?.state ?? {}) };

  const posterValues = await modulePosterValues(program, ctx.cloud);

  // Existing presentation coaching content, rather than an empty slide scaffold.
  if (content?.rules?.length) {
    root.append(element('h1',{textContent:content.framework}));
    const rules=element('div',{className:'module-card-grid'});
    for(const rule of content.rules){
      const card=element('article',{className:'module-card'});
      card.append(element('h2',{textContent:rule.letter+' – '+rule.title}),element('p',{textContent:rule.lead}));
      for(const [label,items] of [['כדאי לעשות',rule.do],['כדאי להימנע',rule.avoid]]){
        card.append(element('h3',{textContent:label}));const list=element('ul');for(const item of items??[])list.append(element('li',{textContent:item}));card.append(list);
      }
      rules.append(card);
    }
    root.append(rules);
    if (program === 'rokhim-olam') {
      // This lesson consists solely of reading cards. Record a visit,
      // without claiming that the group completed an assessment.
      if (ctx.cloud && !ctx.cloud.readOnly && !saved) {
        localState.viewed = true;
        await draftStore.write(localState);
      }
      return { flush: async () => true };
    }
  }
  const slides = content?.slides?.length ? content.slides : [{
    id: 'intro',
    title: { he: 'הפתרון שלנו', ar: 'حلّنا' },
    bodyField: 'poster-project',
  }];

  const grid = element('div', { className: 'module-card-grid' });
  for (const slide of slides) {
    const card = element('article', { className: 'module-card' });
    card.append(element('h2', { textContent: labelFor(slide.title, language) }));
    const fromPoster = slide.bodyField ? posterValues[slide.bodyField] : '';
    const body = localState.notes[slide.id] ?? fromPoster ?? '';
  localState.notes[slide.id] = body;
    const area = element('textarea', { rows: 4, value: body, readOnly: Boolean(ctx.cloud?.readOnly) });
    area.addEventListener('input', () => { localState.notes[slide.id] = area.value; });
    card.append(area);
    grid.append(card);
  }

  const status = element('p', { className: 'module-shell-status', role: 'status' });
  const toolbar = element('div', { className: 'module-toolbar-row' });
  const printBtn = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: language === 'ar' ? 'طباعة' : 'הדפסה',
  });
  printBtn.addEventListener('click', () => window.print());
  const saveBtn = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: ctx.cloud ? (language === 'ar' ? 'حفظ في السحابة' : 'שמירה בענן') : (language === 'ar' ? 'حفظ محلي' : 'שמירה מקומית'),
    hidden: Boolean(ctx.cloud?.readOnly),
  });
  saveBtn.addEventListener('click', async () => {
    try {
      if (await draftStore.write(localState) === false) throw new Error('Draft save failed');
      status.textContent = ctx.cloud ? (language === 'ar' ? 'تم الحفظ في السحابة' : 'נשמר בענן') : (language === 'ar' ? 'تم الحفظ' : 'נשמר מקומית');
    } catch { status.textContent = language === 'ar' ? 'فشل الحفظ' : 'השמירה נכשלה'; }
  });
  toolbar.append(printBtn, saveBtn);

  if (!content) showContentMissing(root, language);
  root.append(grid, toolbar, status);
  let baseline=JSON.stringify(localState);
  return {async flush(){
    if (ctx.cloud?.readOnly || JSON.stringify(localState)===baseline) return true;
    const snapshot=serialize();
    if(await draftStore.write(snapshot)===false)return false;
    baseline=JSON.stringify(snapshot);
    return baseline===JSON.stringify(localState);
  }};
}

export function serialize() {
  return structuredClone(localState);
}

export function restore(state) {
  if (state && typeof state === 'object') localState = structuredClone(state);
}

export function renderPrint(root) {
  root.querySelector('.module-toolbar-row')?.remove();
}