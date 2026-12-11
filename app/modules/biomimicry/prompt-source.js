import { formatResearch } from './workspace.js';
import { MATERIAL_PROPERTIES, optionLabel, productIdeas, productValue } from './product-options.js';

export const SCENES = {
  overview: {
    he: 'מבט כללי על המוצר', ar: 'نظرة عامة على المنتج',
    instruction: 'Show the complete product and its main features.',
  },
  usage: {
    he: 'המוצר בסביבת השימוש', ar: 'المنتج في بيئة استخدامه',
    instruction: 'Show the product in its intended setting and make its use clear through the product and surroundings, without people or hands.',
  },
  inspiration: {
    he: 'תקריב המנגנון הביומימטי', ar: 'لقطة مقرّبة للآلية المستوحاة من الطبيعة',
    instruction: 'Show a close-up of the product feature inspired by the mechanism in nature.',
  },
};

function join(...values) {
  return values.flat().filter(value => typeof value === 'string' && value.trim()).join(' · ');
}

export function promptInputs(research, product, language) {
  const source = formatResearch(research, language);
  const productField = key => productValue(product, key, language);
  const idea = productIdeas(product, research).find(idea => idea.id === (product.finalIdeaId ?? research.selectedIdea));
  const material = row => join(row.material, MATERIAL_PROPERTIES.filter(([id]) => row.properties?.includes(id))
    .map(option => option[language === 'ar' ? 2 : 1]).join(', '));
  return {
    organism: source.organism,
    bioSystem: source.system,
    ability: research.helps || source.abilities || source.principle,
    problem: optionLabel(product, 'problemCategory', language) || productField('problemCategory') || product.problem || idea?.problem,
    location: product.problemLocation || productField('where'),
    problemDesc: join(product.problem, product.need),
    solutionType: productField('solutionType'),
    action: optionLabel(product, 'function', language) || productField('function'),
    productName: product.name,
    productFunction: productField('function'),
    // The biological inspiration or user action is not necessarily the physical mechanism.
    mechanism: product.physicalMechanism,
    part: product.performingPart || ((product.parts ?? []).filter(part => part.name?.trim()).length === 1 ? (product.parts ?? []).find(part => part.name?.trim()).name : ''),
    howItWorks: join(product.physicalMechanism, productField('howWorks'), product.natureLink),
    usage: product.usageSteps || productField('howWorks'),
    user: productField('audience'),
    where: productField('where'),
    when: productField('when'),
    size: productField('size'),
    shape: productField('shape'),
    colorApproach: optionLabel(product, 'color', language),
    colorDetails: join(product.colorDetails || product.color, product.colorHex),
    material: join(productField('texture'), (product.parts ?? []).map(material),
      (product.materialRows ?? []).map(row => join(row.material, row.property)), product.materials),
    angles: Object.keys(SCENES),
    bg: product.imageBackground,
  };
}

export function promptIssues(values) {
  const text = values.productFunction?.trim() ?? '';
  return {
    longFunction: text.length > 150 || text.split(/\s+/).length > 15,
    scenes: values.angles?.length !== 3 || Object.keys(SCENES).some(id => !values.angles.includes(id)),
  };
}

function applyTemplate(template, values) {
  return template.replace(/\$\{(\w+)\}/g, (_, key) =>
    Array.isArray(values[key]) ? values[key].join(', ') : values[key] ?? '');
}

export function buildApprovedPrompt(content, version, scene, language = 'he') {
  const { values, feedback } = version;
  const camera = version.camera?.[scene];
  const viewpoint = camera && content.fields.find(field => field.id === 'angles')?.choices
    ?.find(choice => choice.he === camera);
  const identity = 'Keep the same product identity across all three images: preserve its silhouette, proportions, colors, materials, part placement and mechanism. Use the overview image as a visual reference when provided.';
  const original = applyTemplate(content.prompt.replace('VIEWING ANGLES (exactly 2 required)', 'PRODUCT VIEW')
    .replace('Selected angles:', 'Image objective:'), { ...values, angles: join(SCENES[scene].instruction, viewpoint?.[language], identity) });
  if (!feedback) return original;
  const unspecified = language === 'ar' ? 'غير محدد' : 'לא צוין';
  return applyTemplate(content.refinement, {
    originalPrompt: original,
    allDislikes: [...(feedback.options ?? []).map(index => content.feedback[index]?.[language]), feedback.dislikeText]
      .filter(Boolean).join('; ') || unspecified,
    changeText: feedback.changeText || unspecified,
    ideasText: feedback.ideasText || unspecified,
  });
}
