import { transferResearchAnswers } from '../core/research-transfer.js';
import { migrateResearch } from './research-schema.js';

const productTypes = ['physical', 'smart', 'app', 'web', 'digital'];

export function spaceCandidates(data, language, proposalAudience) {
  const answers = migrateResearch(data);
  const answer = key => typeof answers[key] === 'string' ? answers[key].trim() : '';
  const join = (...parts) => parts.filter(Boolean).join(' – ');
  const joined = (...keys) => join(...keys.map(answer));
  const lines = window.researchSource[language].split('\n');
  function selected(n, i=0) {
    const key = 'q'+n+'-'+i;
    const part = lines.find(line => line.startsWith(n+'|')).split('|')[2+i];
    const options = part.slice(1).split(';');
    return [answers[key]].flat().filter(Number.isInteger).map(index =>
      part[0]==='#' && index===options.length-1 ? answer(key+'-other') || options[index] : options[index]
    ).filter(Boolean).join(', ');
  }
  const check = [0,1,2].map(i => {
    const result = selected(20,i);
    return result && (i+1)+'. '+result;
  });
  return {
    'poster-project': answer('q16-0'),
    'solution-type': productTypes.includes(answers.__productType) ? answers.__productType : '',
    'short-desc': answer('q17-0'),
    problem: answer('q1-0'),
    target: join(selected(2) || proposalAudience, answer('q4-0')),
    research1: join(answer('q8-0'),selected(9),answer('q9-1')),
    research2: join(selected(10),answers['q10-0']===0 && answer('q10-1'),joined('q11-0','q11-1')),
    findings1: joined('q12-0','q12-1'), findings2: joined('q12-2','q12-3'), findings3: joined('q12-4','q12-5'),
    question: joined('q15-0','q15-1'),
    requirements1: answer('q5-1'), requirements2: answer('q5-2'), requirements3: answer('q5-3'),
    solution: join(...[0,3,6].map(i => joined('q18-'+i,'q18-'+(i+1),'q18-'+(i+2)))),
    use1: answer('q19-1'), use2: answer('q19-2'), use3: answer('q19-3'),
    feedback: check.filter(Boolean).join(', '),
    improvement: join(selected(22),joined('q22-1','q22-2')),
    value: joined('q23-1','q23-2'),
    slogan: answer('q24-0'),
  };
}

export function prefillSpacePoster(draft, language, limits) {
  return transferResearchAnswers(draft, spaceCandidates(draft.research, language,
    draft.researchTransfer?.proposalAudience), limits, draft.research?.__posterImported);
}
