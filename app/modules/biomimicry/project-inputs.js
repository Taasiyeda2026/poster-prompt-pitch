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
    feedback: [peerFeedback.join(' · '), product.peerFeedback],
    improvement: [state?.biomimicryReview?.improvements, product.improvement],
    conclusion: [research.summary, research.principle, source.abilities, research.advantage],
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

export function prefillPosterValues(draft, project, questions, language, proposalImports = {}) {
  const answers = projectAnswers(project, language);
  const values = { ...draft.values };
  const review = structuredClone(draft.biomimicryReview ?? {});
  const imported = review.importedValues ??= {};
  const research = project?.modules?.research;
  const product = moduleState(project, 'product');
  const latestResearchReviewed = !research?.revision || product.researchReviewedRevision === research.revision;
  const suggestions = {};
  let changed = false;
  for (const { id, maxLength } of questions) {
    if (id === 'solution' && !latestResearchReviewed) continue;
    const candidates = answers[id] ?? [];
    // Keep names and scientific explanations intact, even when they need a manual edit to fit.
    const critical = ['organism', 'mechanism', 'solution'].includes(id);
    const suggestion = critical
      ? candidates.find(value => typeof value === 'string' && value.trim())?.trim()
      : fitProjectAnswer(candidates, maxLength, language);
    if (!suggestion) continue;
    const canReplace = !review.edited?.[id] &&
      (!values[id] || values[id] === imported[id] || values[id] === proposalImports[id]);
    if (!canReplace || (maxLength && suggestion.length > maxLength)) {
      if (critical && values[id] !== suggestion) suggestions[id] = suggestion;
      continue;
    }
    if (values[id] === suggestion && imported[id] === suggestion) continue;
    values[id] = suggestion;
    imported[id] = suggestion;
    changed = true;
  }
  const filled = changed ? { ...draft, values, biomimicryReview: review } : draft;
  return Object.keys(suggestions).length ? { ...filled, researchSuggestions: suggestions } : filled;
}

export const POSTER_IMAGE_ROLES = {main:'overview',one:'organism',two:'inspiration'};
export async function syncPosterImages(draft, project, readImage, {sandbox=false} = {}) {
  const source = moduleState(project,'prompt');
  const review = structuredClone(draft.biomimicryReview ?? {});
  const imported = review.importedImages ??= {};
  const images = {...draft.images};
  let changed=false;
  const errors=[];
  for (const [slot,role] of Object.entries(POSTER_IMAGE_ROLES)) {
    const hash=source.images?.[role];
    if (!hash || review.editedImages?.[slot]) continue;
    const currentHash=project.media?.[slot];
    if (currentHash===hash && images[slot]) continue;
    // On older real posters with unknown provenance preserve authored images.
    // Sandbox is a test group; its old untracked test images can be refreshed.
    if (images[slot] && !sandbox && (!imported[slot] || currentHash!==imported[slot])) continue;
    try {
      images[slot]=await readImage(hash);
      imported[slot]=hash;
      changed=true;
    } catch { errors.push(slot); }
  }
  return {draft:changed?{...draft,images,biomimicryReview:review}:draft,errors};
}
