import { formatResearch } from './workspace.js';
import { productIdea, productValue } from './product-options.js';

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
  return {
    'poster-project': [product.name],
    'short-desc': [productIdea(product, research), product.function],
    problem: [product.problem],
    need: [product.need],
    organism: [source.organism],
    system: [source.system],
    mechanism: [source.mechanism],
    function: [research.helps, research.advantage],
    question: [product.researchQuestion || source.researchQuestion],
    product: [value('function')],
    solution: [value('natureLink'), product.howWorks, product.usageSteps],
    feedback: [product.peerFeedback, prompt.approvedPrompt?.feedback?.dislikeText ?? prompt.feedback?.dislikeText ?? prompt.feedback],
    improvement: [product.improvement, prompt.approvedPrompt?.feedback?.changeText ?? prompt.feedback?.changeText],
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
