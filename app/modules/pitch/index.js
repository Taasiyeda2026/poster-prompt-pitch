import {
  validateContent,
  createDraftStore,
  posterFieldValues,
  readPosterDraft,
  labelFor,
  element,
} from '../contract.js';
import { showContentMissing } from '../shell.js';

let localState = { roles: {}, sections: {} };
let draftStore;
let readOnly = false;
let cloudApi = null;

export async function validate(content) {
  return validateContent(content);
}

export async function mount(root, ctx) {
  const { program, language, content } = ctx;
  cloudApi = ctx.cloud || null;
  readOnly = Boolean(cloudApi?.readOnly);
  draftStore = createDraftStore(program, 'pitch', program === 'spacetech' ? cloudApi?.posterId : null);

  let saved = null;
  if (cloudApi?.readModule) {
    try { saved = await cloudApi.readModule(); } catch { saved = null; }
  }
  if (!saved) {
    const local = await draftStore.read();
    saved = local?.state ?? null;
  }
  localState = { roles: {}, sections: {}, ...(saved || {}) };

  const posterDraft = program === 'spacetech' && cloudApi ? null : await readPosterDraft(program);
  const posterValues = posterFieldValues(posterDraft);
  if (cloudApi?.readPosterValues) {
    try {
      Object.assign(posterValues, await cloudApi.readPosterValues());
    } catch { /* keep local */ }
  }

  const sections = content?.sections?.length ? content.sections : null;
  const roles = content?.presenterRoles?.length ? content.presenterRoles : [
    { id: 'p1', label: { he: 'מציג/ה 1', ar: 'مقدّم/ة 1' } },
    { id: 'p2', label: { he: 'מציג/ה 2', ar: 'مقدّم/ة 2' } },
  ];

  if (!content || !sections?.length) {
    showContentMissing(root, language);
    return;
  }

  if (content.title || cloudApi?.groupTitle) {
    root.append(element('h1', {
      textContent: labelFor(content.title, language) || cloudApi.groupTitle,
    }));
  }
  if (content.intro) {
    root.append(element('p', {
      className: 'module-shell-status',
      textContent: labelFor(content.intro, language),
    }));
  }
  if (cloudApi?.groupTitle) {
    root.append(element('p', {
      className: 'module-shell-status',
      textContent: `${language === 'ar' ? 'المجموعة' : 'קבוצה'}: ${cloudApi.groupTitle}`,
    }));
  }

  const roleBlock = element('section', { className: 'module-section' });
  roleBlock.append(element('h2', {
    textContent: language === 'ar' ? 'تعيين الأدوار بين المشاركين' : 'חלוקת הצגה בין המשתתפים',
  }));
  for (const role of roles) {
    const field = element('div', { className: 'module-field' });
    field.append(element('label', {
      htmlFor: `pitch-role-${role.id}`,
      textContent: labelFor(role.label, language),
    }));
    const input = element('input', {
      id: `pitch-role-${role.id}`,
      value: localState.roles[role.id] ?? '',
      autocomplete: 'off',
      readOnly,
    });
    input.addEventListener('input', () => { localState.roles[role.id] = input.value; });
    field.append(input);
    roleBlock.append(field);
  }

  const sectionBlock = element('div', { className: 'module-card-grid' });
  for (const section of sections) {
    const card = element('article', { className: 'module-card' });
    card.append(element('h2', { textContent: labelFor(section.title, language) }));
    if (section.roleId) {
      const role = roles.find(item => item.id === section.roleId);
      if (role) {
        card.append(element('p', {
          className: 'module-shell-status',
          textContent: `${language === 'ar' ? 'الدور' : 'תפקיד'}: ${labelFor(role.label, language)}`,
        }));
      }
    }
    if (section.hint) {
      card.append(element('p', {
        className: 'module-shell-status',
        textContent: labelFor(section.hint, language),
      }));
    }
    const imported = section.mapToPoster ? posterValues[section.mapToPoster] : '';
    const value = localState.sections[section.id] ?? imported ?? '';
    localState.sections[section.id] = value;
    const area = element('textarea', { rows: 4, value, readOnly });
    area.addEventListener('input', () => { localState.sections[section.id] = area.value; });
    card.append(area);
    if (section.mapToPoster && imported && !saved?.sections?.[section.id]) {
      card.append(element('p', {
        className: 'module-shell-status',
        textContent: language === 'ar' ? 'تم الاستيراد من الملصق' : 'יובא מתוכן הפוסטר',
      }));
    }
    sectionBlock.append(card);
  }

  const status = element('p', { className: 'module-shell-status', role: 'status' });
  const toolbar = element('div', { className: 'module-toolbar-row' });
  let savedState = JSON.stringify(localState);
  let pendingSave;
  async function flush(force = false) {
    if (readOnly) return true;
    if (pendingSave) return pendingSave;
    const snapshot = serialize();
    if (!force && savedState === JSON.stringify(snapshot)) return true;
    pendingSave = (async () => {
      await draftStore.write(snapshot);
      if (cloudApi?.writeModule) await cloudApi.writeModule(snapshot);
      savedState = JSON.stringify(snapshot);
      return savedState === JSON.stringify(localState);
    })();
    try {
      return await pendingSave;
    } finally {
      pendingSave = null;
    }
  }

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
        if (!await flush(true)) return;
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

  root.append(roleBlock, sectionBlock, toolbar, status);
  return { flush };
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
