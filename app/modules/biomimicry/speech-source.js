import { formatResearch, fromResearch } from './workspace.js';
import { optionLabel, productIdea, productValue } from './product-options.js';

const stripPeriod = value => value?.trim().replace(/[.。]$/, '') || '';

export function speechInputs(poster, research, product, language) {
  const values = poster.state?.values ?? {};
  const source = formatResearch(research, language);
  return {
    team: values['group-name'] || poster.state?.groupName,
    name: values['poster-project'] || product.name,
    topic: values['short-desc'] || productIdea(product, research) || product.function,
    problem: values.problem || product.problem,
    problemType: productValue(product, 'problemCategory', language),
    organism: values.organism || source.organism,
    habitat: fromResearch(research.organism?.habitatName, language) || fromResearch(research.organism?.habitat, language),
    ability: research.helps || source.abilities || source.principle,
    system: values.system || source.system,
    mechanism: values.mechanism || source.mechanism,
    function: values.function || research.helps || source.abilities,
    solution: values.solution || product.natureLink || product.physicalMechanism,
    productType: values['solution-type'] || product.productType,
    imitation: optionLabel(product, 'natureLink', language).replace(/^(?:ב|في )/, '') || product.natureLink,
    outcome: values.product || productValue(product, 'function', language),
    insight: values.conclusion || poster.state?.biomimicryReview?.improvements || research.summary || source.principle,
  };
}

export function speechSegments(content, inputs, language) {
  return content.parts.flatMap(part => part.lines.map((line, index) => ({
    id: part.id + '-' + index,
    part: part.id,
    title: part.title[language],
    text: line[language].replace(/\{\{(\w+)\}\}/g, (_, key) =>
      stripPeriod(inputs[key]) || '(' + content.placeholders[key][language] + ')'),
  })));
}

/** Keep the four original sections when possible, split or join adjacent sections otherwise. */
export function speakerParts(segments, participants) {
  const count = Math.max(1, participants.length);
  const original = [...new Set(segments.map(segment => segment.part))];
  if (count <= original.length) {
    return participantsFor(count, participants, i => segments.filter(segment =>
      Math.floor(original.indexOf(segment.part) * count / original.length) === i));
  }
  return participantsFor(count, participants, i => segments.slice(
    Math.floor(i * segments.length / count),
    Math.floor((i + 1) * segments.length / count),
  ));
}

function participantsFor(count, participants, lines) {
  return Array.from({ length: count }, (_, i) => ({ name: participants[i], lines: lines(i) }));
}
