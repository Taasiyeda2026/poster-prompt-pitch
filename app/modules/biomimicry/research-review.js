import { researchFields } from './research-fields.js';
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
    [t(...researchFields.organism), source.organism],
    [t(...researchFields.reason), state.reason],
    [t(...researchFields.system), source.system],
    [t(...researchFields.challenge), state.challenge],
    [t(...researchFields.helps), state.helps],
    [t(...researchFields.mechanism), state.mechanism],
    [t(...researchFields.advantage), state.advantage],
    [t(...researchFields.parts), state.parts?.map(part => [part.name, part.role].filter(Boolean).join(' – ')).join('\n')],
    [t(...researchFields.principle), source.principle],
    [t(...researchFields.ideas), state.ideas?.map(idea => [idea.problem, idea.idea].filter(Boolean).join(' – ')).join('\n')],
    [t(...researchFields.decision), source.idea],
    [t(...researchFields.decisionReason), state.decisionReason],
    [t(...researchFields.summary), state.summary],
    [t(...researchFields.openQuestion), state.openQuestion],
  ];
  root.append(
    element('h1', { textContent: t('חקר הקבוצה', 'بحث المجموعة') }),
    section(t('תשובות שמורות', 'الإجابات المحفوظة'), [summary(labels, '—')]),
  );
}
