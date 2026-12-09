import { createBiomimicryModuleApi } from '../../core/cloud/biomimicry-project.js';
import { element } from '../contract.js';
import { formatResearch, localized, section, summary } from './workspace.js';
export { validate, serialize, restore, renderPrint } from './workspace.js';

export async function mount(root, ctx) {
  if (!ctx.projectBinding.fromStaff) throw new Error('denied');
  const { state } = await createBiomimicryModuleApi(ctx.projectBinding, 'research').read();
  const source = formatResearch(state, ctx.language);
  const t = (he, ar) => localized(ctx, he, ar);
  const labels = [
    [t('האורגניזם', 'الكائن الحي'), source.organism],
    [t('סיבת הבחירה', 'سبب الاختيار'), state.reason],
    [t('המערכת', 'الجهاز'), source.system],
    [t('האתגר', 'التحدّي'), state.challenge],
    [t('תפקיד המערכת', 'وظيفة الجهاز'), state.helps],
    [t('המנגנון', 'الآلية'), state.mechanism],
    [t('היתרון', 'الميزة'), state.advantage],
    [t('חלקים ותפקידים', 'الأجزاء والوظائف'), state.parts?.map(part => [part.name, part.role].filter(Boolean).join(' – ')).join('\n')],
    [t('העיקרון מהטבע', 'المبدأ من الطبيعة'), source.principle],
    [t('הרעיונות', 'الأفكار'), state.ideas?.map(idea => [idea.problem, idea.idea].filter(Boolean).join(' – ')).join('\n')],
    [t('הרעיון שנבחר', 'الفكرة المختارة'), source.idea],
    [t('נימוק הבחירה', 'سبب اختيار الفكرة'), state.decisionReason],
    [t('סיכום', 'الملخّص'), state.summary],
    [t('שאלה פתוחה', 'سؤال مفتوح'), state.openQuestion],
  ];
  root.append(
    element('h1', { textContent: t('חקר הקבוצה', 'بحث المجموعة') }),
    section(t('תשובות שמורות', 'الإجابات المحفوظة'), [summary(labels, '—')]),
  );
}
