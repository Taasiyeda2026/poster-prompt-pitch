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

let localState = { answers: {} };
let draftStore;
let readOnly = false;
let cloudApi = null;

export async function validate(content) {
  return validateContent(content);
}

function choiceField(question, language, value, onChange) {
  const wrap = element('div', { className: 'module-chip-options', role: 'group' });
  const options = question.options ?? [];
  for (const option of options) {
    const labelText = typeof option === 'string' ? option : labelFor(option, language);
    const id = `research-${question.id}-${labelText}`;
    const chip = element('label', { className: 'module-chip' });
    const input = element('input', {
      type: question.kind === 'multi' ? 'checkbox' : 'radio',
      name: `research-${question.id}`,
      id,
      value: labelText,
      checked: Array.isArray(value) ? value.includes(labelText) : value === labelText,
      disabled: readOnly,
    });
    input.addEventListener('change', () => {
      if (question.kind === 'multi') {
        const selected = [...wrap.querySelectorAll('input:checked')].map(node => node.value);
        onChange(selected);
      } else {
        onChange(input.value);
      }
    });
    chip.append(input, document.createTextNode(labelText));
    wrap.append(chip);
  }
  if (options.includes('אחר') || options.some(opt => labelFor(opt, language) === 'אחר' || labelFor(opt, language) === 'آخر')) {
    const other = element('input', {
      type: 'text',
      className: 'module-other-input',
      placeholder: language === 'ar' ? 'خيار آخر' : 'אחר…',
      value: typeof value === 'string' && !options.includes(value) ? value : '',
      disabled: readOnly,
    });
    other.addEventListener('input', () => onChange(other.value));
    wrap.append(other);
  }
  return wrap;
}

export async function mount(root, ctx) {
  const { program, language, content } = ctx;
  cloudApi = ctx.cloud || null;
  readOnly = Boolean(cloudApi?.readOnly);
  draftStore = createDraftStore(program, 'research');

  let saved = null;
  if (cloudApi?.readModule) {
    try { saved = await cloudApi.readModule(); } catch { saved = null; }
  }
  if (!saved) {
    const local = await draftStore.read();
    saved = local?.state ?? null;
  }
  localState = { answers: {}, ...(saved || {}) };
  if (!localState.answers) localState.answers = {};

  const posterDraft = await readPosterDraft(program);
  const posterValues = posterFieldValues(posterDraft);
  if (cloudApi?.readPosterValues) {
    try {
      Object.assign(posterValues, await cloudApi.readPosterValues());
    } catch { /* keep local poster values */ }
  }

  const sections = normalizeResearchSections(content, language);
  if (!content || !sections?.length) {
    showContentMissing(root, language);
    return;
  }

  if (cloudApi?.groupTitle) {
    root.append(element('p', {
      className: 'module-shell-status',
      textContent: `${language === 'ar' ? 'المجموعة' : 'קבוצה'}: ${cloudApi.groupTitle}`,
    }));
  }

  const form = element('form', { className: 'module-research-form' });
  form.addEventListener('submit', event => event.preventDefault());

  for (const section of sections) {
    const block = element('section', { className: 'module-section' });
    block.append(element('h2', { textContent: labelFor(section.title, language) }));
    if (section.intro) {
      block.append(element('p', {
        className: 'module-shell-status',
        textContent: labelFor(section.intro, language),
      }));
    }
    for (const question of section.questions ?? []) {
      const field = element('div', { className: 'module-field' });
      const label = labelFor(question.label, language);
      field.append(element('label', { htmlFor: `research-${question.id}`, textContent: label }));
      if (question.prompt) {
        field.append(element('p', {
          className: 'module-shell-status',
          textContent: labelFor(question.prompt, language),
        }));
      }
      const value = localState.answers[question.id]
        ?? (question.mapToPoster ? posterValues[question.mapToPoster] : '')
        ?? '';
      if (question.kind === 'choice' || question.kind === 'multi' || question.options?.length) {
        field.append(choiceField(question, language, value, next => {
          localState.answers[question.id] = next;
        }));
      } else {
        const input = element('textarea', {
          id: `research-${question.id}`,
          rows: 3,
          maxLength: question.maxLength ?? 2000,
          value: typeof value === 'string' ? value : '',
          readOnly,
        });
        input.addEventListener('input', () => {
          localState.answers[question.id] = input.value;
        });
        field.append(input);
      }
      block.append(field);
    }
    form.append(block);
  }

  const status = element('p', { className: 'module-shell-status', role: 'status' });
  const toolbar = element('div', { className: 'module-toolbar-row' });
  if (!readOnly) {
    const saveBtn = element('button', {
      type: 'button',
      className: 'shell-btn',
      textContent: cloudApi
        ? (language === 'ar' ? 'حفظ في السحابة' : 'שמירה בענן')
        : (language === 'ar' ? 'حفظ محلي' : 'שמירה מקומית'),
    });
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      try {
        await draftStore.write(localState);
        if (cloudApi?.writeModule) await cloudApi.writeModule(serialize());
        status.textContent = cloudApi
          ? (language === 'ar' ? 'تم الحفظ في السحابة' : 'נשמר בענן')
          : (language === 'ar' ? 'تم الحفظ محليًا' : 'נשמר מקומית');
      } catch {
        status.textContent = language === 'ar' ? 'فشل الحفظ' : 'השמירה נכשלה';
      } finally {
        saveBtn.disabled = false;
      }
    });
    toolbar.append(saveBtn);
  }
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
