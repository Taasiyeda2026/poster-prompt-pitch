import { formatResearch } from './workspace.js';
import { optionLabel, productValue } from './product-options.js';

export const SCENES = {
  overview: {
    he: 'מבט כללי על המוצר', ar: 'نظرة عامة على المنتج',
    instruction: 'Show the complete product and its main features.',
  },
  usage: {
    he: 'המחשת השימוש במוצר', ar: 'توضيح طريقة استخدام المنتج',
    instruction: 'Show the product in its intended setting and make its use clear through the product and surroundings, without people or hands.',
  },
  inspiration: {
    he: 'המחשת הקשר למנגנון בטבע', ar: 'توضيح صلة المنتج بالآلية في الطبيعة',
    instruction: 'Show a close-up of the product feature inspired by the mechanism in nature.',
  },
};

function join(...values) {
  return values.flat().filter(value => typeof value === 'string' && value.trim()).join(' · ');
}

export function promptInputs(research, product, language) {
  const source = formatResearch(research, language);
  const productField = key => productValue(product, key, language);
  return {
    organism: source.organism,
    bioSystem: source.system,
    ability: research.helps || source.principle,
    problem: productField('problemCategory') || product.problem,
    location: product.problemLocation,
    problemDesc: join(product.problem, product.need),
    solutionType: productField('solutionType'),
    action: productField('function'),
    productName: product.name,
    productFunction: productField('function'),
    mechanism: product.howWorks || product.natureLink,
    part: join((product.parts ?? []).map(part => join(part.name, part.role))),
    howItWorks: join(productField('howWorks'), product.natureLink),
    usage: product.usageSteps || productField('howWorks'),
    user: productField('audience'),
    where: productField('where'),
    when: productField('when'),
    size: productField('size'),
    shape: productField('shape'),
    colorApproach: optionLabel(product, 'color', language),
    colorDetails: product.color,
    material: productField('texture') || join((product.materialRows ?? []).map(row => join(row.material, row.property))),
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
  const original = applyTemplate(content.prompt.replace('VIEWING ANGLES (exactly 2 required)', 'PRODUCT VIEW')
    .replace('Selected angles:', 'Image objective:'), { ...values, angles: SCENES[scene].instruction });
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
