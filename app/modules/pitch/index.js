import {
  validateContent,
  createModuleStore,
  modulePosterValues,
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

function pitchCard(title, value, readOnly, update, { rows = 4, label, before = [] } = {}) {
  const card = element('article', { className: 'module-card' });
  card.append(element('h2', { textContent: title }), ...before);
  const area = element('textarea', { rows, value, readOnly, ...(label ? { ariaLabel: label } : {}) });
  area.addEventListener('input', () => update(area.value));
  card.append(area);
  return card;
}

export async function mount(root, ctx) {
  if (ctx.program === 'biomimicry-elementary' && ctx.content?.approvedBiomimicrySpeech) {
    const { mountApprovedSpeech } = await import('../biomimicry/approved-speech.js');
    return mountApprovedSpeech(root, ctx, pitchCard);
  }
  const { program, language, content } = ctx;
  cloudApi = ctx.cloud || null;
  readOnly = Boolean(cloudApi?.readOnly);
  draftStore = createModuleStore(program, 'pitch', cloudApi);

  const saved = (await draftStore.read())?.state ?? null;
  localState = { roles: {}, sections: {}, ...(saved || {}) };

  const posterValues = await modulePosterValues(program, cloudApi);
  const space = program === 'spacetech';
  const t = (he,ar) => language === 'ar' ? ar : he;
  if(space) localState.rehearsal ??= {};

  const portzot = program === 'portzot-derech';
  const sections = portzot ? content.questions.map(question => ({
    id: question.id, title: question.label,
    mapToPoster: ({ project_name: 'projectName', idea: 'solution', main_value: 'value',
      feedback: 'feedbackReceived', improvement: 'improvementsAfterFeedback' })[question.id] ?? question.id,
  })) : content?.sections?.length ? content.sections : null;
  if (portzot) Object.assign(posterValues, cloudApi?.researchAnswers);
  if (portzot && cloudApi?.members?.length) posterValues.presenterCount = String(cloudApi.members.length);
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

  if (cloudApi?.members?.length) root.append(element('p', {
    className: 'module-shell-status', textContent: cloudApi.members.join(', '),
  }));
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
  // Meeting 9, source 34687A46-11CF-4D47-9923-81CD245D1E1B v1.0.
  // Preserve the seven saved cards. Inspiration comes from the group's poster.
  const parts=space ? [
    ['hook',t('המשתמש והצורך','المستخدم والحاجة')],
    ['idea',t('הרעיון ואופן הפעולה','الفكرة وطريقة العمل')],
    [null,t('ההשראה מהחלל','الإلهام من الفضاء')],
    ['close',t('הערך למשתמש ומשפט הסיום','القيمة للمستخدم والجملة الختامية')]
  ].map(([start,title],i)=>{
    const box=element('section',{className:'module-section pitch-part'});
    box.append(element('h2',{textContent:(i+1)+' · '+title}));
    const grid=element('div',{className:'module-card-grid'});
    box.append(grid);
    if(!start){
      grid.append(element('p',{textContent:t('איזו יכולת מעולם החלל נתנה לנו השראה?', 'ما القدرة من عالم الفضاء التي ألهمتنا؟')}));
      if(posterValues.research2)grid.append(element('p',{textContent:posterValues.research2}));
    }
    return {start,box,grid};
  }) : [];
  let destination=sectionBlock;
  for (const section of sections) {
    if(space)destination=parts.find(part=>part.start===section.id)?.grid ?? destination;
    const before = [];
    if (section.roleId) {
      const role = roles.find(item => item.id === section.roleId);
      if (role) {
        before.push(element('p', {
          className: 'module-shell-status',
          textContent: `${language === 'ar' ? 'الدور' : 'תפקיד'}: ${labelFor(role.label, language)}`,
        }));
      }
    }
    if (section.hint) {
      before.push(element('p', {
        className: 'module-shell-status',
        textContent: labelFor(section.hint, language),
      }));
    }
    const imported = space && section.id === 'use' ? ['use1','use2','use3'].map(key=>posterValues[key]).filter(Boolean).join('\n') : section.mapToPoster ? posterValues[section.mapToPoster] : '';
    const value = localState.sections[section.id] ?? imported ?? '';
    localState.sections[section.id] = value;
    const card = pitchCard(labelFor(section.title, language), value, readOnly,
      text => { localState.sections[section.id] = text; }, { before });
    if (section.mapToPoster && imported && !saved?.sections?.[section.id]) {
      card.append(element('p', {
        className: 'module-shell-status',
        textContent: language === 'ar' ? 'تم الاستيراد من الملصق' : 'יובא מתוכן הפוסטר',
      }));
    }
    destination.append(card);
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
      if (await draftStore.write(snapshot) === false) throw new Error('Draft save failed');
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

  if (!portzot || Object.keys(localState.roles).length) root.append(roleBlock);
  if(space)root.append(element('p',{textContent:t('משך ההצגה כשלוש דקות','مدّة العرض نحو ثلاث دقائق')}),...parts.map(part=>part.box));
  else root.append(sectionBlock);
  if(space){
    const rehearsal=element('section',{className:'module-section spacetech-rehearsal'});
    rehearsal.append(element('h2',{textContent:t('חזרה גנרלית לקראת SpaceTech Expo','تدريب نهائي استعدادًا لـ SpaceTech Expo')}));
    const items=[
      ['roles','כל חברי הצוות יודעים מה להציג','يعرف جميع أعضاء الفريق ما سيعرضونه'],
      ['story','סיפור המיזם מסביר את הבעיה ואת הפתרון','توضح قصة المشروع المشكلة والحل'],
      ['space','הסברנו כיצד טכנולוגיית החלל נתנה השראה','شرحنا كيف ألهمتنا تقنية الفضاء'],
      ['poster','תרגלנו הצגה בעזרת פוסטר החקר','تدرّبنا على العرض باستخدام ملصق البحث'],
      ['practice','תרגלנו את המעברים בין המציגים','تدرّبنا على الانتقال بين مقدّمي العرض']
    ];
    const progress=element('p',{className:'module-shell-status',role:'status'});
    const update=()=>{progress.textContent=t('משימות תרגול שהושלמו: ','مهام التدريب المكتملة: ')+items.filter(([key])=>localState.rehearsal[key]===true).length+'/'+items.length;};
    rehearsal.append(progress);
    for(const [key,he,ar] of items){
      const input=element('input',{type:'checkbox',id:'pitch-rehearsal-'+key,checked:localState.rehearsal[key]===true,disabled:readOnly});
      const label=element('label',{className:'module-field'},[input,element('span',{textContent:t(he,ar)})]);
      input.addEventListener('change',()=>{localState.rehearsal[key]=input.checked;update();});
      rehearsal.append(label);
    }
    update();
    root.append(rehearsal);
  }
  root.append(toolbar, status);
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
