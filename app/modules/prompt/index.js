import {
  validateContent,
  createDraftStore,
  posterFieldValues,
  readPosterDraft,
  labelFor,
  element,
} from '../contract.js';
import { showContentMissing } from '../shell.js';

const SENSITIVE = /participant|student|poster-class|poster-school|names/i;

let localState = { step: 0, prompts: {} };
let draftStore;

function safePosterValues(values) {
  const out = {};
  for (const [key, value] of Object.entries(values)) {
    if (SENSITIVE.test(key)) continue;
    out[key] = value;
  }
  return out;
}

function fillTemplate(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? `[${key}]`);
}

export async function validate(content) {
  return validateContent(content);
}

export async function mount(root, ctx) {
  const { program, profile, language, content } = ctx;
  draftStore = createDraftStore(program, 'prompt');
  const saved = await draftStore.read();
  if (saved?.state) localState = { step: 0, prompts: {}, ...saved.state };

  const posterDraft = await readPosterDraft(program);
  const posterValues = safePosterValues(posterFieldValues(posterDraft));

  const steps = content?.steps?.length ? content.steps : [{
    id: 'main',
    title: { he: 'הדמיית פתרון', ar: 'تصوّر الحل' },
    template: 'Product visualization: {{poster-project}}. Description: {{short-desc}}. Problem: {{problem}}. Solution includes: {{solution}}. Style: educational poster, no text overlay. Image slot: main product render.',
    imageSlots: ['main-image'],
  }];

  let activeStep = localState.step ?? 0;
  if (activeStep >= steps.length) activeStep = 0;

  const stepNav = element('div', { className: 'module-wizard-steps' });
  const body = element('div', { className: 'module-section' });
  const output = element('pre', { className: 'module-prompt-output' });
  const status = element('p', { className: 'module-shell-status', role: 'status' });

  function renderStep() {
    const step = steps[activeStep];
    body.replaceChildren();
    body.append(element('h2', { textContent: labelFor(step.title, language) }));
    if (!content) {
      body.append(element('p', {
        className: 'module-scaffold',
        textContent: language === 'ar' ? 'محتوى القالب غير متوفر – يُستخدم قالب افتراضي.' : 'תוכן התבנית טרם הוגדר – נעשה שימוש בתבנית ברירת מחדל.',
      }));
    }
    const text = fillTemplate(step.template ?? '', posterValues);
    localState.prompts[step.id] = text;
    output.textContent = text;
    if (step.imageSlots?.length) {
      body.append(element('p', {
        textContent: (language === 'ar' ? 'فتحات الصور: ' : 'חריצי תמונה: ') + step.imageSlots.join(', '),
      }));
    }
    for (const btn of stepNav.querySelectorAll('button')) {
      btn.classList.toggle('active', Number(btn.dataset.index) === activeStep);
    }
  }

  steps.forEach((step, index) => {
    const btn = element('button', {
      type: 'button',
      textContent: labelFor(step.title, language) || `שלב ${index + 1}`,
    });
    btn.dataset.index = String(index);
    btn.addEventListener('click', () => {
      activeStep = index;
      localState.step = index;
      renderStep();
    });
    stepNav.append(btn);
  });

  const toolbar = element('div', { className: 'module-toolbar-row' });
  const copyBtn = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: language === 'ar' ? 'نسخ' : 'העתקה',
  });
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(output.textContent ?? '');
      status.textContent = language === 'ar' ? 'تم النسخ' : 'הועתק ללוח';
    } catch {
      status.textContent = language === 'ar' ? 'تعذّر النسخ' : 'ההעתקה נכשלה';
    }
  });
  const saveBtn = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: language === 'ar' ? 'حفظ محلي' : 'שמירה מקומית',
  });
  saveBtn.addEventListener('click', async () => {
    localState.step = activeStep;
    const ok = await draftStore.write(localState);
    status.textContent = ok !== false
      ? (language === 'ar' ? 'تم الحفظ' : 'נשמר מקומית')
      : (language === 'ar' ? 'فشل الحفظ' : 'השמירה נכשלה');
  });
  toolbar.append(copyBtn, saveBtn);

  if (!content) showContentMissing(root, language);
  root.append(stepNav, body, output, toolbar, status);
  renderStep();
}

export function serialize() {
  return structuredClone(localState);
}

export function restore(state) {
  if (state && typeof state === 'object') localState = structuredClone(state);
}

export function renderPrint(root) {
  root.querySelector('.module-toolbar-row')?.remove();
  root.querySelector('.module-wizard-steps')?.remove();
}