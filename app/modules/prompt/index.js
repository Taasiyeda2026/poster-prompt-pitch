import {
  validateContent,
  createModuleStore,
  modulePosterValues,
  labelFor,
  element,
} from '../contract.js';
import { showContentMissing } from '../shell.js';
import { generatePrompt, applyAiPoster } from './wizard-generate.js';
import { WIZARD_UI, t as uiT } from './wizard-strings.js';

const SENSITIVE = /participant|student|poster-class|poster-school|names/i;

const KIND_RESET_KEYS = [
  'category', 'shape', 'size', 'material', 'components', 'digital',
  'appearance', 'operation', 'action',
];

let localState = { step: 0, prompts: {} };
let draftStore;
let readOnly = false;

function safePosterValues(values) {
  const out = {};
  for (const [key, value] of Object.entries(values)) {
    if (SENSITIVE.test(key)) continue;
    out[key] = value;
  }
  return out;
}

function isWizardContent(content) {
  return Boolean(content?.wizard?.steps?.length && content?.wizard?.chipGroups);
}

function emptyWizardState() {
  return { format: 'wizard', step: 0, kind: '', values: {}, outputs: [], editingDomain: false };
}

function fillTemplate(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? `[${key}]`);
}

function choiceLabel(choice, language) {
  return choice?.[language] ?? choice?.he ?? '';
}

function groupChoices(wizard, key) {
  return wizard.chipGroups?.[key]?.choices ?? [];
}

function chipVal(values, key) {
  const v = values[key];
  return Array.isArray(v) ? v : [];
}

function isDigitalKind(kind) {
  return ['web', 'app', 'digital'].includes(kind);
}

function rankedIndices(wizard, state, key) {
  const all = groupChoices(wizard, key).map((_, i) => i);
  const cat = chipVal(state.values, 'category')[0];
  const domain = chipVal(state.values, 'domain')[0];
  const { domainProfiles = [], profiles = {}, coreCounts = {} } = wizard;
  const ranked = [...new Set([
    ...(domainProfiles[domain]?.[key] ?? []),
    ...(!isDigitalKind(state.kind) ? (profiles[String(cat)]?.[key] ?? []) : []),
    ...all,
  ])].filter(i => all.includes(i));
  const limit = key === 'domain' ? all.length : (coreCounts[key] ?? wizard.chipGroups?.[key]?.coreCount ?? all.length);
  const vals = chipVal(state.values, key);
  const visible = [...new Set([...ranked.slice(0, limit), ...vals.filter(i => all.includes(i))])];
  const rest = ranked.filter(i => !visible.includes(i));
  return { visible, rest, all };
}

function selectedDomain(state) {
  const d = chipVal(state.values, 'domain')[0];
  return Number.isInteger(d) && d >= 0 ? d : null;
}

function applyPosterToWizard(state, posterValues, productTypes) {
  const values = { ...state.values };
  let kind = state.kind;
  if (!String(values.name ?? '').trim() && posterValues['poster-project']) {
    values.name = posterValues['poster-project'];
  }
  if (!String(values.purpose ?? '').trim() && posterValues['short-desc']) {
    values.purpose = posterValues['short-desc'];
  }
  if (!kind && posterValues['solution-type']) {
    const candidate = posterValues['solution-type'];
    if (productTypes?.some(pt => pt.id === candidate)) kind = candidate;
  }
  return { ...state, kind, values };
}

async function persistState(state) {
  if (draftStore && !readOnly) await draftStore.write(state);
}

export async function validate(content) {
  return validateContent(content);
}

export async function mount(root, ctx) {
  if (ctx.program === 'biomimicry-elementary' && ctx.content?.approvedBiomimicryPrompt) {
    const { mountApprovedPrompt } = await import('../biomimicry/approved-prompt.js');
    return mountApprovedPrompt(root, ctx);
  }
  const { program, language, content } = ctx;
  draftStore = createModuleStore(program, 'prompt', ctx.cloud);
  readOnly = Boolean(ctx.cloud?.readOnly);

  const saved = await draftStore.read();

  if (isWizardContent(content)) {
    localState = emptyWizardState();
    if (saved?.state?.format === 'wizard' || saved?.state?.values) {
      localState = { ...localState, ...structuredClone(saved.state) };
    }
    return await mountWizard(root, ctx);
  }

  localState = { step: 0, prompts: {}, ...structuredClone(saved?.state ?? {}) };
  return await mountLegacy(root, ctx);
}

async function mountLegacy(root, ctx) {
  const { language, content } = ctx;
  const posterValues = safePosterValues(await modulePosterValues(ctx.program, ctx.cloud));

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
        textContent: language === 'ar'
          ? 'محتوى القالب غير متوفر – يُستخدم قالب افتراضي.'
          : 'תוכן התבנית טרם הוגדר – נעשה שימוש בתבנית ברירת מחדל.',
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
    textContent: ctx.cloud ? (language === 'ar' ? 'حفظ في السحابة' : 'שמירה בענן') : (language === 'ar' ? 'حفظ محلي' : 'שמירה מקומית'),
    hidden: readOnly,
  });
  saveBtn.addEventListener('click', async () => {
    localState.step = activeStep;
    try {
      if (await draftStore.write(localState) === false) throw new Error('Draft save failed');
      status.textContent = ctx.cloud ? (language === 'ar' ? 'تم الحفظ في السحابة' : 'נשמר בענן') : (language === 'ar' ? 'تم الحفظ' : 'נשמר מקומית');
    } catch { status.textContent = language === 'ar' ? 'فشل الحفظ' : 'השמירה נכשלה'; }
  });
  toolbar.append(copyBtn, saveBtn);

  if (!content) showContentMissing(root, language);
  root.append(stepNav, body, output, toolbar, status);
  renderStep();
  let baseline=JSON.stringify(localState);
  return {async flush(){if(readOnly||JSON.stringify(localState)===baseline)return true;const snapshot=serialize();if(await draftStore.write(snapshot)===false)return false;baseline=JSON.stringify(snapshot);return baseline===JSON.stringify(localState);}};
}

async function mountWizard(root, ctx) {
  const { language, content } = ctx;
  const wizard = content.wizard;
  const ai = wizard.aiVisualization === true;
  const AI_UI = {
    imported: {he:'המידע שמילאתם בפוסטר כבר מופיע כאן. השלימו רק מה שחסר.',ar:'المعلومات التي أدخلتموها في الملصق تظهر هنا. أكملوا ما ينقص فقط.'},
    aiIntegration:{he:'כיצד שילבנו בינה מלאכותית במיזם?',ar:'كيف دمجنا الذكاء الاصطناعي في المشروع؟'},
    aiPlaceholder:{he:'היכולת של הבינה המלאכותית בפתרון',ar:'قدرة الذكاء الاصطناعي في الحل'},
    solution:{he:'מהו הפתרון שפיתחנו?',ar:'ما الحل الذي طورناه؟'},
    target:{he:'קהל יעד',ar:'الفئة المستهدفة'},
    missingAI:{he:'השלימו כיצד הבינה המלאכותית משתלבת בפתרון.',ar:'أكملوا كيف يندمج الذكاء الاصطناعي في الحل.'}
  };
  const posterValues = safePosterValues(await modulePosterValues(ctx.program, ctx.cloud));
  localState = ai ? applyAiPoster(localState, posterValues, wizard.productTypes, language) : applyPosterToWizard(localState, posterValues, wizard.productTypes);

  const progress = element('div', { className: 'prompt-wizard-progress', role: 'list' });
  const panel = element('div', { className: 'prompt-wizard-panel module-section' });
  const output = element('pre', {
    className: 'module-prompt-output prompt-wizard-output',
    hidden: true,
  });
  const error = element('p', { className: 'prompt-wizard-error', role: 'alert' });
  const nav = element('div', { className: 'prompt-wizard-nav' });
  const status = element('p', { className: 'module-shell-status', role: 'status' });

  const backBtn = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: uiT(WIZARD_UI.back, language),
  });
  const nextBtn = element('button', {
    type: 'button',
    className: 'shell-btn prompt-wizard-primary',
    textContent: uiT(WIZARD_UI.next, language),
  });
  const navStatus = element('span', { className: 'prompt-wizard-nav-status', role: 'status' });
  nav.append(backBtn, navStatus, nextBtn);

  const toolbar = element('div', { className: 'module-toolbar-row' });
  const resetBtn = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: uiT(WIZARD_UI.reset, language),
    hidden: readOnly,
  });
  const saveBtn = element('button', {
    type: 'button',
    className: 'shell-btn',
    textContent: ctx.cloud ? (language === 'ar' ? 'حفظ في السحابة' : 'שמירה בענן') : uiT(WIZARD_UI.saveLocal, language),
    hidden: readOnly,
  });
  toolbar.append(resetBtn, saveBtn);

  let autosaveTimer;
  function scheduleSave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => persistState(localState).catch(() => { status.textContent = uiT(WIZARD_UI.saveFail, language); }), 400);
  }

  function syncOutput() {
    const body = localState.outputs?.[0]?.body ?? '';
    output.textContent = body;
    output.hidden = localState.step < 2 || !body;
  }

  function setChipGroup(key, indices) {
    localState.values[key] = indices;
    localState.outputs = [];
    scheduleSave();
  }

  function setText(key, value) {
    localState.values[key] = value;
    localState.outputs = [];
    scheduleSave();
  }

  function onKindChange(kind) {
    if (localState.kind === kind) return;
    localState.kind = kind;
    for (const k of KIND_RESET_KEYS) {
      delete localState.values[k];
      delete localState.values[`${k}Other`];
    }
    if (ai && localState.posterContext?.operation) localState.values.operation = localState.posterContext.operation;
    localState.outputs = [];
    scheduleSave();
    render();
  }

  function buildChipField(key, heading, { multi = true, custom = true, showNoPreference = false } = {}) {
    const field = element('div', { className: 'prompt-wizard-field' });
    field.append(element('h3', { textContent: uiT(heading, language) }));
    const { visible, rest } = rankedIndices(wizard, localState, key);
    const vals = chipVal(localState.values, key);
    const options = element('div', {
      className: 'prompt-wizard-options',
      role: 'group',
    });
    options.setAttribute('aria-label', uiT(heading, language));

    const makeChip = (index, inputType) => {
      const label = element('label', { className: 'prompt-wizard-chip' });
      const input = element('input', {
        type: inputType,
        name: `prompt-${key}`,
        value: String(index),
        disabled: readOnly,
      });
      input.checked = vals.includes(index);
      input.addEventListener('change', () => {
        if (inputType === 'radio') {
          setChipGroup(key, index >= 0 ? [index] : []);
        } else {
          const selected = [...(ai ? field : options).querySelectorAll('input:checked')]
            .map(el => Number(el.value))
            .filter(x => x >= 0);
          setChipGroup(key, selected);
        }
        if (key === 'category' || key === 'domain') {
          if (key === 'domain') localState.editingDomain = false;
          render();
        }
      });
      label.append(input, document.createTextNode(choiceLabel(groupChoices(wizard, key)[index], language)));
      return label;
    };

    for (const i of visible) options.append(makeChip(i, multi ? 'checkbox' : 'radio'));
    if (showNoPreference && !multi && key !== 'domain') {
      const label = element('label', { className: 'prompt-wizard-chip' });
      const input = element('input', {
        type: 'radio',
        name: `prompt-${key}`,
        value: '-1',
        disabled: readOnly,
      });
      input.checked = !vals.length;
      input.addEventListener('change', () => setChipGroup(key, []));
      label.append(input, document.createTextNode(uiT(WIZARD_UI.noPreference, language)));
      options.append(label);
    }
    field.append(options);

    if (rest.length || custom) {
      const details = element('details', { className: 'prompt-wizard-other' });
      if (localState.values[`${key}Other`]) details.open = true;
      const summary = element('summary', { textContent: uiT(WIZARD_UI.moreOptions, language) });
      details.append(summary);
      const extra = element('div', { className: 'prompt-wizard-extra' });
      if (rest.length) {
        const more = element('div', { className: 'prompt-wizard-options' });
        for (const i of rest) more.append(makeChip(i, multi ? 'checkbox' : 'radio'));
        extra.append(more);
      }
      if (custom) {
        const otherInput = element('input', {
          type: 'text',
          className: 'prompt-wizard-text-input',
          value: localState.values[`${key}Other`] ?? '',
          placeholder: uiT(WIZARD_UI.otherPh, language),
          disabled: readOnly,
          maxLength: 250,
        });
        otherInput.addEventListener('input', () => setText(`${key}Other`, otherInput.value));
        extra.append(otherInput);
      }
      details.append(extra);
      field.append(details);
    }
    return field;
  }

  function buildTextField(key, heading, placeholder, multi = false) {
    const field = element('div', { className: 'prompt-wizard-field' });
    field.append(element('label', { textContent: uiT(heading, language), htmlFor: `prompt-field-${key}` }));
    const props = {
      id: `prompt-field-${key}`,
      className: multi ? 'prompt-wizard-textarea' : 'prompt-wizard-text-input',
      placeholder: uiT(placeholder, language),
      disabled: readOnly,
    };
    if (!multi) {
      props.maxLength = 250;
      props.value = localState.values[key] ?? '';
    }
    const input = element(multi ? 'textarea' : 'input', props);
    if (multi) input.value = localState.values[key] ?? '';
    input.addEventListener('input', () => setText(key, input.value));
    field.append(input);
    return field;
  }

  function buildKindField() {
    const field = element('div', { className: 'prompt-wizard-field prompt-wizard-kind' });
    field.append(element('h3', { textContent: uiT(WIZARD_UI.kindQuestion, language) }));
    const options = element('div', { className: 'prompt-wizard-options' });
    for (const pt of wizard.productTypes ?? []) {
      const label = element('label', { className: 'prompt-wizard-chip' });
      const input = element('input', {
        type: 'radio',
        name: 'prompt-kind',
        disabled: readOnly || (ai && wizard.productTypes.some(type => type.id === posterValues['solution-type'])),
        value: pt.id,
      });
      input.checked = localState.kind === pt.id;
      input.addEventListener('change', () => onKindChange(pt.id));
      label.append(input, document.createTextNode(labelFor(pt.label, language)));
      options.append(label);
    }
    field.append(options);
    return field;
  }

  function renderProgress() {
    progress.replaceChildren();
    const titles = content.wizard.steps.map((s, i) => labelFor(s.title, language) || uiT(WIZARD_UI.progress, language)[i]);
    titles.forEach((title, i) => {
      const span = element('span', {
        className: i === localState.step ? 'active' : i < localState.step ? 'done' : '',
        textContent: title,
        role: 'listitem',
      });
      progress.append(span);
    });
  }

  function renderStep0(panelEl) {
    if (ai) {
      panelEl.append(element('p',{className:'prompt-wizard-tip',textContent:uiT(AI_UI.imported,language)}),
        buildKindField(),
        buildTextField('name',WIZARD_UI.nameLabel,WIZARD_UI.namePh),
        buildTextField('purpose',WIZARD_UI.purposeLabel,WIZARD_UI.purposePh,true),
        buildTextField('target',AI_UI.target,'',true),
        buildTextField('solution',AI_UI.solution,'',true),
        buildTextField('aiIntegration',AI_UI.aiIntegration,AI_UI.aiPlaceholder,true));
      return;
    }
    const domain = selectedDomain(localState);
    const choosing = domain === null || localState.editingDomain;

    if (choosing) {
      panelEl.append(buildChipField('domain', WIZARD_UI.domainQuestion, { multi: false, custom: false }));
      if (localState.editingDomain && domain !== null) {
        const cancel = element('button', {
          type: 'button',
          className: 'shell-btn',
          textContent: uiT(WIZARD_UI.domainCancel, language),
        });
        cancel.addEventListener('click', () => {
          localState.editingDomain = false;
          render();
        });
        panelEl.append(cancel);
      }
    } else {
      const row = element('div', { className: 'prompt-wizard-domain-selected' });
      const info = element('div');
      info.append(
        element('span', { className: 'prompt-wizard-muted', textContent: uiT(WIZARD_UI.domainSelected, language) }),
        element('strong', { textContent: choiceLabel(groupChoices(wizard, 'domain')[domain], language) }),
      );
      const change = element('button', {
        type: 'button',
        className: 'shell-btn',
        textContent: uiT(WIZARD_UI.domainChange, language),
        disabled: readOnly,
      });
      change.addEventListener('click', () => {
        localState.editingDomain = true;
        render();
      });
      row.append(info, change);
      panelEl.append(row);
      panelEl.append(
        buildKindField(),
        buildTextField('name', WIZARD_UI.nameLabel, WIZARD_UI.namePh),
        buildTextField('purpose', WIZARD_UI.purposeLabel, WIZARD_UI.purposePh, true),
        buildChipField('aud', WIZARD_UI.aud),
        buildChipField('space', WIZARD_UI.space),
      );
    }
  }

  function renderStep1(panelEl) {
    panelEl.append(element('h2', { textContent: uiT(WIZARD_UI.step1Title, language) }));
    panelEl.append(element('p', {
      className: 'prompt-wizard-tip',
      textContent: uiT(WIZARD_UI.step1Tip, language),
    }));
  if (isDigitalKind(localState.kind)) {
      panelEl.append(buildChipField('digital', WIZARD_UI.digital));
      panelEl.append(
        buildTextField('appearance', WIZARD_UI.appearanceDigital, WIZARD_UI.appearanceDigitalPh, true),
      );
    } else {
      panelEl.append(
        buildChipField('category', WIZARD_UI.category, { multi: false, custom: false }),
        buildChipField('shape', WIZARD_UI.shape, { multi: true, showNoPreference: true }),
        buildChipField('size', WIZARD_UI.size, { multi: false, showNoPreference: true }),
        buildChipField('material', WIZARD_UI.material),
        buildChipField('components', WIZARD_UI.components),
        buildTextField('appearance', WIZARD_UI.appearance, WIZARD_UI.appearancePh, true),
      );
    }
    panelEl.append(
      buildChipField('action', WIZARD_UI.action),
      buildTextField('operation', WIZARD_UI.operation, WIZARD_UI.operationPh, true),
      buildChipField('place', WIZARD_UI.place),
      buildChipField('colors', WIZARD_UI.colors),
      buildChipField('look', WIZARD_UI.look),
    );
  }

  function renderStep2(panelEl) {
    const finish = element('div', { className: 'prompt-wizard-finish' });
    finish.append(
      element('h2', { textContent: uiT(WIZARD_UI.finishTitle, language) }),
      element('p', { textContent: uiT(WIZARD_UI.finishSub, language) }),
    );
    const copyRow = element('div', { className: 'prompt-wizard-copy-row' });
    const copyBtn = element('button', {
      type: 'button',
      className: 'shell-btn prompt-wizard-primary',
      textContent: uiT(WIZARD_UI.copyPromptOnly, language),
    });
    copyBtn.addEventListener('click', () => copyOutput(status));
    copyRow.append(copyBtn);
    finish.append(
      copyRow,
      element('p', {
        className: 'prompt-wizard-hint',
        textContent: uiT(WIZARD_UI.finishHint1, language),
      }),
    );
    panelEl.append(finish);
  }

  async function copyOutput(statusEl) {
    const value = localState.outputs?.[0]?.body ?? output.textContent ?? '';
    try {
      await navigator.clipboard.writeText(value);
      statusEl.textContent = uiT(WIZARD_UI.copied, language);
    } catch {
      statusEl.textContent = uiT(WIZARD_UI.copyFail, language);
    }
  }

  function render() {
    renderProgress();
    error.textContent = '';
    panel.replaceChildren();
    if (localState.step === 0) renderStep0(panel);
    else if (localState.step === 1) renderStep1(panel);
    else renderStep2(panel);
    panel.append(error);

    backBtn.hidden = localState.step === 0;
    backBtn.disabled = localState.step === 0 || readOnly;
    nextBtn.hidden = localState.step === 2
      || (!ai && localState.step === 0 && (selectedDomain(localState) === null || localState.editingDomain));
    nextBtn.textContent = localState.step === 1
      ? uiT(WIZARD_UI.nextGenerate, language)
      : uiT(WIZARD_UI.next, language);
    syncOutput();
  }

  backBtn.addEventListener('click', () => {
    localState.step = Math.max(0, localState.step - 1);
    scheduleSave();
    render();
  });

  nextBtn.addEventListener('click', () => {
    error.textContent = '';
    if (localState.step === 0) {
      if (!ai && (selectedDomain(localState) === null || localState.editingDomain)) {
        error.textContent = uiT(WIZARD_UI.errDomain, language);
        return;
      }
      if (!localState.kind || !String(localState.values.name ?? '').trim() || !String(localState.values.purpose ?? '').trim()) {
        error.textContent = uiT(WIZARD_UI.errStep0, language);
        return;
      }
      if (ai && !String(localState.values.aiIntegration ?? '').trim()) {
        error.textContent = uiT(AI_UI.missingAI, language);
        return;
      }
      localState.step = 1;
    } else if (localState.step === 1) {
      if (!String(localState.values.appearance ?? '').trim()) {
        error.textContent = uiT(WIZARD_UI.errAppearance, language);
        return;
      }
      const body = generatePrompt(wizard, localState);
      localState.outputs = [{ body }];
      localState.step = 2;
    }
    scheduleSave();
    render();
  });

  resetBtn.addEventListener('click', () => {
    if (!confirm(uiT(WIZARD_UI.resetConfirm, language))) return;
    localState = emptyWizardState();
    localState = ai ? applyAiPoster(localState, posterValues, wizard.productTypes, language) : applyPosterToWizard(localState, posterValues, wizard.productTypes);
    scheduleSave();
    render();
  });

  saveBtn.addEventListener('click', async () => {
    clearTimeout(autosaveTimer);
    try {
      if (await draftStore.write(localState) === false) throw new Error('Draft save failed');
      status.textContent = ctx.cloud ? (language === 'ar' ? 'تم الحفظ في السحابة' : 'נשמר בענן') : uiT(WIZARD_UI.saved, language);
    } catch { status.textContent = uiT(WIZARD_UI.saveFail, language); }
  });

  if (!content) showContentMissing(root, language);
  root.append(progress, panel, output, nav, toolbar, status);
  render();
  let baseline=JSON.stringify(localState);
  return {async flush(){clearTimeout(autosaveTimer);if(readOnly||JSON.stringify(localState)===baseline)return true;const snapshot=serialize();if(await draftStore.write(snapshot)===false)return false;baseline=JSON.stringify(snapshot);return baseline===JSON.stringify(localState);}};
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
  root.querySelector('.prompt-wizard-progress')?.remove();
  root.querySelector('.prompt-wizard-nav')?.remove();
  const out = root.querySelector('.module-prompt-output');
  if (out) out.hidden = false;
}