import {
  validateContent,
  createDraftStore,
  posterFieldValues,
  readPosterDraft,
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
  draftStore = createDraftStore(program, 'presentation');
  const saved = await draftStore.read();
  if (saved?.state) localState = saved.state;

  const posterDraft = await readPosterDraft(program);
  const posterValues = posterFieldValues(posterDraft);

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
    const area = element('textarea', { rows: 4, value: body });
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
    textContent: language === 'ar' ? 'حفظ محلي' : 'שמירה מקומית',
  });
  saveBtn.addEventListener('click', async () => {
    const ok = await draftStore.write(localState);
    status.textContent = ok !== false
      ? (language === 'ar' ? 'تم الحفظ' : 'נשמר מקומית')
      : (language === 'ar' ? 'فشل الحفظ' : 'השמירה נכשלה');
  });
  toolbar.append(printBtn, saveBtn);

  if (!content) showContentMissing(root, language);
  root.append(grid, toolbar, status);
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