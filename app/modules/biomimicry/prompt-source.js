import { formatResearch } from './workspace.js';
import { describeMaterial, productColors, optionLabel, productIdeas, productValue } from './product-options.js';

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
    howItWorks: join(product.physicalMechanism, productField('howWorks'), productField('natureLink')),
    usage: join(product.usageSteps, productField('howWorks')),
    user: productField('audience'),
    where: productField('where'),
    when: productField('when'),
    size: productField('size'),
    shape: productField('shape'),
    colorApproach: optionLabel(product, 'color', language),
    colorDetails: productColors(product, language),
    material: join(productField('texture'), (product.parts ?? []).map(part => describeMaterial(part, language)),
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

/** One request for three separate files; ratios match the elementary poster product boxes.
 * The usage image is an alternative for the main product box; the organism box is reserved for research.
 */
export const POSTER_IMAGE_FORMATS = {
  overview: { width:357, height:271, target:'main-image-box' },
  usage: { width:357, height:271, target:'main-image-box' },
  inspiration: { width:357, height:162, target:'image-box-2' },
};
export function buildCombinedPrompt(content, version, language = 'he') {
  const { values, feedback } = version;
  const views = Object.entries(SCENES).map(([id, scene], index) => {
    const format = POSTER_IMAGE_FORMATS[id];
    const angle = content.fields.find(field=>field.id==='angles')?.choices?.find(choice=>choice.he===version.camera?.[id]);
    return `${index+1}. ${id.toUpperCase()} — landscape aspect ratio ${format.width}:${format.height} (poster frame proportions, use high resolution). ${scene.instruction} Camera: ${angle?.[language] ?? 'appropriate to the requested view'}.`;
  }).join('\n');
  const original = applyTemplate(content.prompt.replace('VIEWING ANGLES (exactly 2 required)', 'THREE SEPARATE OUTPUT IMAGES').replace('Selected angles:', 'Required image set:'), {...values,angles:views});
  const combined = original + '\n\nOUTPUT CONTRACT:\nGenerate exactly THREE separate high-resolution images in one request, one image per view above. Do not combine into a collage, grid, contact sheet, or split panel. All three show exactly the same product design, silhouette, proportions, colors, materials and mechanism. Keep generous safe margins so the product fits its poster frame without stretching or cropping important details. The overview and usage views are alternative images for the main product frame. The mechanism close-up is intended for the wide mechanism frame. Do not generate an organism-only image. If the interface cannot return three images at once, generate the three requested views consecutively in the same conversation using the same design reference.';
  if (!feedback) return combined;
  const unspecified = language==='ar'?'غير محدد':'לא צוין';
  return applyTemplate(content.refinement,{originalPrompt:combined,allDislikes:[...(feedback.options??[]).map(index=>content.feedback[index]?.[language]),feedback.dislikeText].filter(Boolean).join('; ')||unspecified,changeText:feedback.changeText||unspecified,ideasText:feedback.ideasText||unspecified})+'\nApply the changes consistently to all three separate images.';
}

/** Imported answers are authoritative; saved completions fill gaps only.
 * A short explicit product-function completion is retained if the imported answer needs shortening.
 */
export function resolvePromptValues(upstream, completions, parts = []) {
  const result = {...upstream};
  for (const [key,value] of Object.entries(completions ?? {})) {
    if (key === 'usageOther' || key === 'inputLanguages') continue;
    if (typeof value !== 'string') continue;
    if (!upstream[key]?.trim?.() || (key === 'productFunction' && promptIssues(upstream).longFunction)) {
      if (key === 'part' && parts.length && !parts.includes(value)) continue;
      result[key] = value;
    }
  }
  result.usage = [result.usage, !upstream.usage?.trim() ? completions?.usageOther : ''].filter(Boolean).join(', ');
  result.angles = Object.keys(SCENES);
  return result;
}
export function currentPromptVersion(version, values, camera, revisions) {
  if (!version || version.outputMode !== 'combined-v1') return false;
  if (version.revisions?.research !== revisions.research || version.revisions?.product !== revisions.product) return false;
  if (Object.keys(values).some(key => JSON.stringify(values[key]) !== JSON.stringify(version.values?.[key]))) return false;
  return Object.keys(SCENES).every(key => version.camera?.[key] === camera[key]);
}
