import {
  validateContent,
  createDraftStore,
  posterFieldValues,
  readPosterDraft,
  labelFor,
  element,
  normalizeResearchSections,
} from '../contract.js';
import { showContentMissing } from '../shell.js';

let localState = {};
let draftStore;

export async function validate(content) {
  return validateContent(content);
}

export async function mount(root, ctx) {
  const { program, language, content } = ctx;
  draftStore = createDraftStore(program, 'research');
  const saved = await draftStore.read();
  localState = saved?.state ?? { answers: {} };

  const posterDraft = await readPosterDraft(program);
  const posterValues = posterFieldValues(posterDraft);

  const sections = normalizeResearchSections(content, language);
  if (!content || !sections?.length) {
    showContentMissing(root, language);
    return;
  }
  const form = element('form', { className: 'module-research-form' });
  form.addEventListener('submit', event => event.preventDefault());

  for (const section of sections) {
    const block = element('section', { className: 'module-section' });
    block.append(element('h2', { textContent: labelFor(section.title, language) }));
    for (const question of section.questions ?? []) {
      const field = element('div', { className: 'module-field' });
      const label = labelFor(question.label, language);
      field.append(element('label', { htmlFor: `research-${question.id}`, textContent: label }));
      const value = localState.answers[question.id]
        ?? (question.mapToPoster ? posterValues[question.mapToPoster] : '')
        ?? '';
      const input = element('textarea', {
        id: `research-${question.id}`,
        rows: 3,
        maxLength: question.maxLength ?? 2000,
        value,
      });
      input.addEventListener('input', () => {
        localState.answers[question.id] = input.value;
      });
      field.append(input);
      block.append(field);
    }
    form.append(block);
  }

  const status = element('p', { className: 'module-shell-status', role: 'status' });
  const toolbar = element('div', { className: 'module-toolbar-row' });
  const saveBtn = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: language === 'ar' ? 'حفظ محلي' : 'שמירה מקומית',
  });
  saveBtn.addEventListener('click', async () => {
    const ok = await draftStore.write(localState);
    status.textContent = ok !== false
      ? (language === 'ar' ? 'تم الحفظ محليًا' : 'נשמר מקומית')
      : (language === 'ar' ? 'فشل الحفظ' : 'השמירה נכשלה');
  });
  toolbar.append(saveBtn);
  root.append(form, toolbar, status);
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