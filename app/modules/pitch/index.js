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

export async function validate(content) {
  return validateContent(content);
}

export async function mount(root, ctx) {
  const { program, profile, language, content } = ctx;
  draftStore = createDraftStore(program, 'pitch');
  const saved = await draftStore.read();
  if (saved?.state) localState = { roles: {}, sections: {}, ...saved.state };

  const posterDraft = await readPosterDraft(program);
  const posterValues = posterFieldValues(posterDraft);

  const sections = content?.sections?.length ? content.sections : [{
    id: 'opening',
    title: { he: 'פתיחה', ar: 'افتتاحية' },
    mapToPoster: 'slogan',
  }, {
    id: 'solution',
    title: { he: 'הפתרון', ar: 'الحل' },
    mapToPoster: 'solution',
  }];

  const roles = content?.presenterRoles?.length ? content.presenterRoles : [
    { id: 'p1', label: { he: 'מציג/ה 1', ar: 'مقدّم/ة 1' } },
    { id: 'p2', label: { he: 'מציג/ה 2', ar: 'مقدّم/ة 2' } },
  ];

  const roleBlock = element('section', { className: 'module-section' });
  roleBlock.append(element('h2', {
    textContent: language === 'ar' ? 'تعيين الأدوار' : 'שיוך מציגים',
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
    });
    input.addEventListener('input', () => { localState.roles[role.id] = input.value; });
    field.append(input);
    roleBlock.append(field);
  }

  const sectionBlock = element('div', { className: 'module-card-grid' });
  for (const section of sections) {
    const card = element('article', { className: 'module-card' });
    card.append(element('h2', { textContent: labelFor(section.title, language) }));
    const imported = section.mapToPoster ? posterValues[section.mapToPoster] : '';
    const value = localState.sections[section.id] ?? imported ?? '';
    localState.sections[section.id] = value;
    const area = element('textarea', { rows: 4, value });
    area.addEventListener('input', () => { localState.sections[section.id] = area.value; });
    card.append(area);
    if (section.mapToPoster && imported) {
      card.append(element('p', {
        className: 'module-shell-status',
        textContent: language === 'ar' ? 'تم الاستيراد من مسودة الملصق' : 'יובא מטיוטת הפוסטר',
      }));
    }
    sectionBlock.append(card);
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
      ? (language === 'ar' ? 'تم الحفظ' : 'נשמר מקומית')
      : (language === 'ar' ? 'فشل الحفظ' : 'השמירה נכשלה');
  });
  toolbar.append(saveBtn);

  if (!content) showContentMissing(root, language);
  root.append(roleBlock, sectionBlock, toolbar, status);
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