import { element } from '../contract.js';
import { action, formatResearch, mountProject, section, summary, textField } from './workspace.js';
export { validate, serialize, restore, renderPrint } from './workspace.js';

const questions = {
  reason: ['סיבת הבחירה באורגניזם', 'سبب اختيار الكائن الحي'],
  systemOther: ['מערכת אחרת', 'جهاز آخر'],
  challenge: ['אתגר בטבע', 'التحدّي في الطبيعة'],
  helps: ['מה המערכת מאפשרת', 'ما الذي يتيحه الجهاز'],
  mechanism: ['איך המנגנון פועל', 'كيف تعمل الآلية'],
  advantage: ['היתרון בטבע', 'الميزة في الطبيعة'],
  principle: ['העיקרון הביולוגי', 'المبدأ الحيوي'],
  decisionReason: ['נימוק בחירת הרעיון', 'سبب اختيار الفكرة'],
  researchQuestion: ['שאלת החקר', 'سؤال البحث'],
  summary: ['סיכום הקבוצה', 'ملخّص المجموعة'],
  openQuestion: ['שאלה פתוחה', 'سؤال مفتوح'],
};

export async function mount(root, ctx) {
  if (!ctx.projectBinding?.fromStaff) throw new Error('denied');
  const draw = (body, { state, t, readOnly, changed }) => {
    const source = formatResearch(state, ctx.language);
    const fields = Object.entries(questions).map(([key, labels]) => textField(t(...labels), state, key, changed, { readOnly }));
    const parts = element('div');
    function drawParts() {
      parts.replaceChildren(...(state.parts ?? []).map((part, i) => element('div', { className: 'bio-part' }, [
        textField(t('החלק', 'الجزء'), part, 'name', changed, { readOnly, max: 100 }),
        textField(t('תפקיד החלק', 'وظيفة الجزء'), part, 'role', changed, { readOnly, max: 250 }),
        ...(readOnly ? [] : [action(t('הסרת חלק', 'إزالة الجزء'), () => {
          state.parts.splice(i, 1);
          changed();
          drawParts();
        })]),
      ])));
    }
    drawParts();
    const selected = element('select', { disabled: readOnly });
    selected.append(new Option(t('בחירה', 'اختيار'), ''));
    for (const idea of state.ideas ?? []) selected.append(new Option(idea.idea || idea.area, idea.id));
    selected.value = state.selectedIdea ?? '';
    selected.addEventListener('change', () => { state.selectedIdea = selected.value; changed(); });
    const ideas = (state.ideas ?? []).map(idea => element('div', { className: 'bio-part' }, [
      textField(t('הבעיה', 'المشكلة'), idea, 'problem', changed, { readOnly, max: 350 }),
      textField(t('הרעיון', 'الفكرة'), idea, 'idea', () => {
        const option = [...selected.options].find(item => item.value === idea.id);
        if (option) option.textContent = idea.idea || idea.area;
        changed();
      }, { readOnly, max: 350 }),
    ]));
    body.append(
      element('h1', { textContent: t('מפגש 6 · חקר הקבוצה', 'اللقاء ٦ · بحث المجموعة') }),
      section(t('האורגניזם והמערכת', 'الكائن الحي والجهاز'), [summary([
        [t('האורגניזם', 'الكائن الحي'), source.organism],
        [t('המערכת', 'الجهاز'), source.system],
      ], t('טרם נבחר', 'لم يُختر بعد'))]),
      section(t('תשובות החקר', 'إجابات البحث'), fields),
      section(t('חלקים ותפקידים', 'الأجزاء والوظائف'), [
        parts, ...(readOnly ? [] : [action(t('הוספת חלק', 'إضافة جزء'), () => {
          (state.parts ??= []).push({});
          changed();
          drawParts();
        })]),
      ]),
      section(t('רעיונות להמצאות', 'أفكار لاختراعات'), [
        ...ideas, element('label', { className: 'module-field' }, [t('הרעיון שנבחר', 'الفكرة المختارة'), selected]),
      ]),
    );
  };
  draw.describe = state => Object.entries(questions).filter(([key]) => state[key])
    .map(([key, labels]) => [labels[ctx.language === 'ar' ? 1 : 0], state[key]]);
  return mountProject(root, ctx, 'research', [], draw);
}
