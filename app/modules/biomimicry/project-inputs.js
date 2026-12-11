import { formatResearch } from './workspace.js';
import { describeMaterial, productColors, productIdea, productValue } from './product-options.js';

export const PEER_FEEDBACK = [
  ['purpose', 'להבהיר את מטרת המוצר', 'توضيح هدف المنتج'],
  ['mechanism', 'להסביר את הקשר לטבע', 'شرح الصلة بالطبيعة'],
  ['use', 'להקל את השימוש', 'تسهيل الاستخدام'],
  ['design', 'לשפר את העיצוב', 'تحسين التصميم'],
];

function moduleState(state, id) {
  const entry = state?.modules?.[id];
  return entry?.state ?? entry ?? {};
}

export function projectAnswers(state, language) {
  const research = moduleState(state, 'research');
  const product = moduleState(state, 'product');
  const prompt = moduleState(state, 'prompt');
  const source = formatResearch(research, language);
  const value = field => productValue(product, field, language);
  const peerFeedback = PEER_FEEDBACK.filter(([id]) => state?.biomimicryReview?.feedback?.[id])
    .map(item => item[language === 'ar' ? 2 : 1]);
  return {
    'poster-project': [product.name],
    'short-desc': [productIdea(product, research), product.function],
    problem: [product.problem],
    need: [product.need],
    organism: [source.organism],
    system: [source.system],
    mechanism: [source.mechanism],
    function: [research.helps, source.abilities, research.advantage],
    question: [product.researchQuestion || source.researchQuestion],
    product: [value('function'), value('audience'), value('where'), value('texture'), productColors(product, language),
      ...(product.parts ?? []).map(part => describeMaterial(part, language))],
    solution: [product.natureLink, product.physicalMechanism, product.howWorks, product.usageSteps, value('howWorks'), value('natureLink')],
    feedback: [peerFeedback.join(' · '), product.peerFeedback, prompt.approvedPrompt?.feedback?.dislikeText ?? prompt.feedback?.dislikeText ?? prompt.feedback],
    improvement: [state?.biomimicryReview?.improvements, product.improvement, prompt.approvedPrompt?.feedback?.changeText ?? prompt.feedback?.changeText],
    conclusion: [research.summary, research.principle],
  };
}

// The generator receives source values as input, never as a write to the poster.
export function projectModuleInputs(state, language) {
  const output = { ...state?.values };
  for (const [key, entries] of Object.entries(projectAnswers(state, language))) {
    if (!output[key]) {
      const available = entries.filter(value => typeof value === 'string' && value.trim());
      if (available.length) output[key] = [...new Set(available)].join('\n');
    }
  }
  return output;
}

export function fitProjectAnswer(entries, limit, language) {
  const candidates = [...new Set(entries.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
  const whole = candidates.find(value => !limit || value.length <= limit);
  if (whole || !candidates.length) return whole ?? '';
  const segmenter = new Intl.Segmenter(language, { granularity: 'sentence' });
  for (const candidate of candidates) {
    let excerpt = '';
    for (const { segment } of segmenter.segment(candidate)) {
      const next = excerpt + segment;
      if (next.trimEnd().length > limit) break;
      excerpt = next;
    }
    if (excerpt) return excerpt.trimEnd();
  }
  return '';
}

export function prefillPosterValues(draft, project, questions, language) {
  const answers = projectAnswers(project, language);
  const values = { ...draft.values };
  let changed = false;
  for (const { id, maxLength } of questions) {
    if (values[id] || draft.biomimicryReview?.edited?.[id]) continue;
    const suggestion = fitProjectAnswer(answers[id] ?? [], maxLength, language);
    if (!suggestion) continue;
    values[id] = suggestion;
    changed = true;
  }
  return changed ? { ...draft, values } : draft;
}
