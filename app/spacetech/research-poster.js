import { transferResearchAnswers } from '../core/research-transfer.js';

const productTypes = ['physical', 'smart', 'app', 'web', 'digital'];

export function prefillSpacePoster(draft, language, limits) {
  const answers = draft.research ?? {};
  const answer = key => typeof answers[key] === 'string' ? answers[key].trim() : '';
  const join = (...parts) => [...new Set(parts.filter(Boolean))].join(' – ');
  const joined = (...keys) => join(...keys.map(answer));
  const options = window.researchSource?.[language]?.split('\n')
    .find(line => line.startsWith('2|'))?.split('|')[2]?.slice(1).split(';') ?? [];
  const selected = Array.isArray(answers['q2-0']) ? answers['q2-0'] : [];
  const audience = selected.map(index => index === options.length - 1
    ? answer('q2-0-other') : options[index]);
  const identifiedAudience = audience.filter(Boolean);
  const target = join(...(identifiedAudience.length ? identifiedAudience : [draft.researchTransfer?.proposalAudience]),
    answer('q5-0'));
  const improvement = joined('q36-1','q36-2');

  return transferResearchAnswers(draft, {
    'poster-project': answer('q23-0'),
    'solution-type': productTypes.includes(answers.__productType) ? answers.__productType : '',
    problem: answer('q1-0'),
    target,
    research1: answer('q13-0'),
    research2: joined('q15-0','q15-1'),
    findings1: answer('q16-0'), findings2: answer('q16-1'), findings3: answer('q16-2'),
    question: joined('q20-0','q21-0'),
    requirements1: answer('q7-1'), requirements2: answer('q7-2'), requirements3: answer('q7-3'),
    'short-desc': joined('q20-0','q24-0'),
    solution: joined('q25-1','q25-2','q25-3') || answer('q24-0'),
    use1: answer('q29-1'), use2: answer('q29-2'), use3: answer('q29-3'),
    feedback: answer('q31-0'),
    improvement: joined('q35-1','q35-2'),
    value: improvement ? (language === 'ar' ? 'تحسين مخطّط: ' : 'שיפור מתוכנן: ') + improvement : '',
    slogan: answer('q37-0'),
  }, limits, answers.__posterImported);
}
