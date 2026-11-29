#!/usr/bin/env node
/**
 * One-off generator for phase-4 program profiles and module content.
 * Sources only — does not invent pedagogical text.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PROGRAMS = path.join(ROOT, 'app', 'programs');
const MODULES = path.join(ROOT, 'app', 'modules', 'content');

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function writeJson(rel, data) {
  const full = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function loadResearchSource(absPath) {
  const src = read(absPath);
  const m = src.match(/window\.researchSource\s*=\s*(\{[\s\S]*\});?\s*$/);
  if (!m) throw new Error(`researchSource not found in ${absPath}`);
  return vm.runInNewContext(`(${m[1]})`, {}, { timeout: 5000 });
}

function parseResearchWorksheet(raw) {
  const lines = raw.split('\n');
  const stages = [];
  let current = null;
  for (const line of lines) {
    if (line.startsWith('@')) {
      const parts = line.slice(1).split('|');
      current = {
        id: stages.length + 1,
        title: { he: parts[0]?.trim() || '' },
        intro: { he: parts[1]?.trim() || '' },
        questions: []
      };
      stages.push(current);
      continue;
    }
  if (!current) continue;
    const p = line.split('|');
    if (p.length < 2) continue;
    const num = p[0].trim();
    if (!/^\d+$/.test(num)) continue;
    const q = {
      number: Number(num),
      label: { he: p[1].trim() },
      prompt: { he: (p[2] || '').trim() }
    };
    if (q.prompt.he.startsWith('#')) {
      q.options = q.prompt.he
        .slice(1)
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
      q.kind = 'choice';
      delete q.prompt;
    } else if (q.prompt.he.startsWith('%')) {
      q.options = q.prompt.he
        .slice(1)
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
      q.kind = 'singleSelect';
      delete q.prompt;
    } else if (q.prompt.he.startsWith('!')) {
      q.kind = 'structured';
      q.prompt = { he: q.prompt.he.slice(1).trim() };
    } else {
      q.kind = 'text';
    }
    current.questions.push(q);
  }
  return stages;
}

function extractPitchQuestions(htmlPath) {
  const html = read(htmlPath);
  const re = /<label for="([^"]+)">([^<]+)<\/label>/g;
  const fields = [];
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (id === 'aiPromptOutput' || id === 'fullPitch' || id === 'adminPassword') continue;
    fields.push({
      id,
      label: { he: m[2].trim() },
      kind: id === 'studentCount' || id === 'presenterCount' ? 'count' : 'text'
    });
  }
  return fields;
}

function extractPresentationRules(htmlPath) {
  const html = read(htmlPath);
  const start = html.indexOf('const rules = [');
  if (start < 0) throw new Error(`rules not found in ${htmlPath}`);
  const end = html.indexOf('];', start);
  const chunk = html.slice(start + 'const rules = '.length, end + 1);
  // eslint-disable-next-line no-new-func
  return Function(`"use strict"; return (${chunk});`)();
}

function extractJsConst(html, name) {
  const marker = `const ${name}=`;
  const i = html.indexOf(marker);
  if (i < 0) throw new Error(`${name} not found`);
  let j = i + marker.length;
  while (html[j] === ' ') j++;
  const open = html[j];
  if (open !== '{' && open !== '[') throw new Error(`${name}: expected object or array`);
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  const start = j;
  for (; j < html.length; j++) {
    const c = html[j];
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) {
        j++;
        break;
      }
    }
  }
  const expr = html.slice(start, j);
  // eslint-disable-next-line no-new-func
  return Function(`"use strict"; return (${expr});`)();
}

function extractPromptWizardStructure(htmlPath) {
  const html = read(htmlPath);
  const types = extractJsConst(html, 'types');
  const groups = extractJsConst(html, 'groups');
  const coreCounts = html.includes('const coreCounts=') ? extractJsConst(html, 'coreCounts') : null;
  const steps = [
    { id: 0, title: { he: '1. הרעיון שלנו', ar: '1. فكرتنا' } },
    { id: 1, title: { he: '2. איך הוא נראה', ar: '2. كيف يبدو' } },
    { id: 2, title: { he: '3. יוצרים תמונות', ar: '3. ننشئ الصور' } }
  ];
  const productTypes = types.map(([id, he, ar]) => ({
    id,
    label: { he, ar }
  }));
  const chipGroups = Object.fromEntries(
    Object.entries(groups).map(([key, pairs]) => [
      key,
      {
        choices: pairs.map(([he, ar]) => ({ he, ar })),
        coreCount: coreCounts?.[key] ?? null
      }
    ])
  );
  return { steps, productTypes, chipGroups };
}

// --- rokhim-olam from poster.html DEFS ---
const posterHtml = read(path.join(ROOT, 'poster.html'));
const defsMatch = posterHtml.match(/const DEFS=\[([\s\S]*?)\];/);
if (!defsMatch) throw new Error('DEFS not found in poster.html');
const defs = vm.runInNewContext(`[${defsMatch[1]}]`, {}, { timeout: 5000 });

const metaQuestions = [
  {
    id: 'project',
    label: { he: 'שם המיזם / הפתרון' },
    kind: 'text',
    bindTo: 'side-project',
    placeholder: 'שם המיזם',
    accessibleLabel: 'שם המיזם / הפתרון'
  },
  {
    id: 'class',
    label: { he: 'כיתה' },
    kind: 'text',
    bindTo: 'side-class',
    placeholder: 'ה1',
    accessibleLabel: 'כיתה'
  },
  {
    id: 'school',
    label: { he: 'שם בית הספר' },
    kind: 'text',
    bindTo: 'side-school',
    placeholder: 'שם בית הספר',
    accessibleLabel: 'שם בית הספר'
  },
  {
    id: 'students',
    label: { he: 'שמות התלמידים' },
    kind: 'text',
    bindTo: 'side-students',
    placeholder: 'שם, שם, שם...',
    accessibleLabel: 'שמות התלמידים'
  }
];

const textDefs = defs.filter((d) => d.type === 'text');
const posterQuestions = [
  ...metaQuestions,
  ...textDefs.map((d) => ({
    id: d.id.replace(/^c-/, ''),
    label: { he: d.q },
    kind: 'multiline',
    bindTo: d.id,
    placeholder: d.ph || '',
    accessibleLabel: d.q,
    hint: { he: d.hint || '' }
  }))
];

const legacyBoxes = defs
  .filter((d) => d.type === 'text' || d.type === 'image' || d.type === 'header' || d.type === 'meta')
  .map((d) => ({
    id: d.id,
    left: d.x,
    top: d.y,
    width: d.w,
    height: d.h,
    ...(d.q ? { heading: d.q } : {}),
    ...(d.lbl ? { imageLabel: d.lbl } : {}),
    ...(d.type ? { cellType: d.type } : {})
  }));

const rokhimOlam = {
  schemaVersion: 1,
  program: 'rokhim-olam',
  activityMappingExample: {
    gefenNumbers: ['46091'],
    validation: 'server-only',
    season: { mode: 'explicit-allowlist', values: ['school_2027'], status: 'prototype-fixture' }
  },
  layoutMode: 'free-form-legacy',
  legacyDefs: defs,
  questions: posterQuestions,
  boxes: legacyBoxes,
  modules: {
    poster: true,
    research: false,
    prompt: false,
    presentation: true,
    pitch: true
  },
  moduleContent: {
    pitch: 'modules/content/rokhim-olam/pitch.json',
    presentation: 'modules/content/rokhim-olam/presentation.json'
  },
  brand: {
    title: 'רוקחים עולם | פוסטר חקר',
    subtitle: 'פוסטר חקר מדעי-טכנולוגי לפתרון בעיה',
    panelTitle: 'פוסטר רוקחים עולם'
  },
  evidence: {
    repository: 'poster-prompt-pitch',
    commit: 'fa7638920f5ffbb79bfa88f29cb3ff6c0e5b08a7',
    path: 'poster.html'
  },
  sourceProvenance: [
    {
      repository: 'poster-prompt-pitch',
      commit: 'fa7638920f5ffbb79bfa88f29cb3ff6c0e5b08a7',
      paths: ['poster.html', 'pitch.html', 'presentation.html']
    }
  ],
  gaps: ['No dedicated research or image-prompt module in legacy repo root']
};

writeJson('app/programs/rokhim-olam.json', rokhimOlam);

// --- portzot-derech from physical config ---
const portzotConfigUrl = new URL(
  'file:///C:/Users/idan/portzot-derech/poster-builder/src/products/physical/config.js'
);
const portzotConfig = await import(portzotConfigUrl.href);
const fieldDefinitions = portzotConfig.FIELD_DEFINITIONS;
const productTypesPortzot = portzotConfig.PRODUCT_TYPES;
const dynamicQuestions = portzotConfig.DYNAMIC_QUESTIONS;

function portzotQuestionsFromFields() {
  const qs = [];
  for (const f of fieldDefinitions) {
    if (f.type === 'list') {
      for (const n of [1, 2, 3]) {
        qs.push({
          id: `${f.id}_${n}`,
          label: { he: `${f.question} ${n}` },
          kind: 'multiline',
          bindTo: `${f.id}_${n}`,
          maxLength: f.maxCharsPerRow ?? null,
          accessibleLabel: `${f.shortLabel || f.question} ${n}`,
          hint: f.hint ? { he: f.hint } : undefined
        });
      }
    } else if (f.type === 'participants') {
      for (const key of ['student1', 'student2', 'student3', 'className', 'schoolName']) {
        qs.push({
          id: key,
          label: {
            he:
              key === 'className'
                ? 'כיתה'
                : key === 'schoolName'
                  ? 'בית הספר'
                  : `שם תלמידה ${key.replace('student', '')}`
          },
          kind: 'text',
          bindTo: key,
          accessibleLabel: key
        });
      }
    } else {
      qs.push({
        id: f.id,
        label: { he: f.question },
        kind: f.type === 'list' ? 'multiline' : 'multiline',
        bindTo: f.id,
        maxLength: f.maxChars ?? null,
        accessibleLabel: f.shortLabel || f.question,
        hint: f.hint ? { he: f.hint } : undefined,
        dynamic: f.dynamic || undefined
      });
    }
  }
  return qs;
}

const portzotDerech = {
  schemaVersion: 1,
  program: 'portzot-derech',
  activityMappingExample: {
    gefenNumbers: ['67861'],
    validation: 'server-only',
    season: { mode: 'explicit-allowlist', values: ['school_2027'], status: 'prototype-fixture' }
  },
  layoutMode: 'product-flow',
  questions: portzotQuestionsFromFields(),
  productTypes: productTypesPortzot.map((pt) => ({
    id: pt.id,
    label: { he: pt.label }
  })),
  dynamicQuestions,
  fieldDefinitions: fieldDefinitions.map((f) => ({
    id: f.id,
    type: f.type || 'text',
    question: { he: f.question },
    shortLabel: f.shortLabel ? { he: f.shortLabel } : undefined,
    hint: f.hint ? { he: f.hint } : undefined,
    maxChars: f.maxChars,
    maxCharsPerRow: f.maxCharsPerRow,
    dynamic: f.dynamic
  })),
  modules: {
    poster: true,
    research: false,
    prompt: true,
    presentation: false,
    pitch: true
  },
  moduleContent: {
    pitch: 'modules/content/portzot-derech/pitch.json',
    prompt: 'modules/content/portzot-derech/prompt.json'
  },
  brand: {
    title: 'פורצות דרך | פוסטר חקר',
    subtitle: 'יזמות טכנולוגית',
    panelTitle: 'פוסטר פורצות דרך'
  },
  evidence: {
    repository: 'portzot-derech',
    commit: 'be1eac27c643bcb1a3f0c3b5c1fbe9b36fc5100a',
    path: 'poster-builder/src/products/physical/config.js'
  },
  sourceProvenance: [
    {
      repository: 'portzot-derech',
      commit: 'be1eac27c643bcb1a3f0c3b5c1fbe9b36fc5100a',
      paths: [
        'poster-builder/src/products/physical/config.js',
        'final/pitch-activity.html',
        'final/image-prompts.html'
      ]
    }
  ],
  gaps: [
    'Per-school questions_config override in poster_schools merges at runtime — not captured in static profile',
    'app/digital product question sets are empty in source; only physical flow fully sourced',
    'pitch_questions table may override pitch copy per deployment'
  ]
};

writeJson('app/programs/portzot-derech.json', portzotDerech);

// --- scaffold programs ---
const scaffold = (program, gefen, gapLines) => ({
  schemaVersion: 1,
  program,
  activityMappingExample: {
    gefenNumbers: [String(gefen)],
    validation: 'server-only',
    season: { mode: 'explicit-allowlist', values: ['school_2027'], status: 'prototype-fixture' }
  },
  status: 'awaiting-source-content',
  questions: [],
  modules: {
    poster: false,
    research: false,
    prompt: false,
    presentation: false,
    pitch: false
  },
  gaps: gapLines
});

writeJson(
  'app/programs/biomimicry-elementary.json',
  scaffold('biomimicry-elementary', 6089, [
    'No dedicated poster/editor HTML repo with DEFS or questions for gefen 6089',
    'dashboard biomicry1 asset is visual-only per audit report',
    'biomimicry layout exists only in poster_supabase.html DEFAULT_DEFS (cloud editor variant)'
  ])
);
writeJson(
  'app/programs/biomimicry-middle.json',
  scaffold('biomimicry-middle', 53828, [
    'No dedicated poster/editor HTML repo with DEFS or questions for gefen 53828',
    'activity-program-display-name only; no audited question source'
  ])
);
writeJson(
  'app/programs/artificial-intelligence.json',
  scaffold('artificial-intelligence', 9545, [
    'No dedicated poster/editor site or question bank for gefen 9545 (יסודות בינה מלאכותית)',
    'No modules (research/prompt/pitch) located in audited repos'
  ])
);
writeJson(
  'app/programs/applied-ai.json',
  scaffold('applied-ai', 53819, [
    'No dedicated poster/editor site or question bank for gefen 53819 (יישומי AI ברפואה ובחקלאות)',
    'No modules (research/prompt/pitch) located in audited repos'
  ])
);

// --- module content ---
const spinResearch = loadResearchSource('C:\\Users\\idan\\spin-off\\research-data.js');

writeJson('app/modules/content/spacetech/research.json', {
  schemaVersion: 1,
  module: 'research',
  program: 'spacetech',
  approvalNeeded: false,
  sourceProvenance: {
    repository: 'spin-off',
    commit: 'db846f8a186b0fbd0a429656fcf0416c291796c3',
    path: 'research-data.js'
  },
  locales: {
    he: { stages: parseResearchWorksheet(spinResearch.he) },
    ar: { stages: parseResearchWorksheet(spinResearch.ar) }
  },
  rawFormat: 'pipe-delimited-worksheet-v1'
});

const promptStructure = extractPromptWizardStructure('C:\\Users\\idan\\spin-off\\prompt-v2.html');
writeJson('app/modules/content/spacetech/prompt.json', {
  schemaVersion: 1,
  module: 'prompt',
  program: 'spacetech',
  approvalNeeded: false,
  sourceProvenance: {
    repository: 'spin-off',
    commit: 'db846f8a186b0fbd0a429656fcf0416c291796c3',
    path: 'prompt-v2.html'
  },
  wizard: promptStructure,
  imageOutput: {
    steps: 3,
    aspectByProductType: { physical: '1:1', smart: '1:1', app: '9:16', web: '16:9', digital: '16:9' }
  }
});

const stPresentation = extractPresentationRules('C:\\Users\\idan\\spin-off\\presentation.html');
writeJson('app/modules/content/spacetech/presentation.json', {
  schemaVersion: 1,
  module: 'presentation',
  program: 'spacetech',
  approvalNeeded: false,
  sourceProvenance: {
    repository: 'spin-off',
    commit: 'db846f8a186b0fbd0a429656fcf0416c291796c3',
    path: 'presentation.html'
  },
  framework: 'קתימב״ה',
  rules: stPresentation
});

writeJson('app/modules/content/premium/research.json', {
  schemaVersion: 1,
  module: 'research',
  program: 'premium',
  approvalNeeded: true,
  approvalNote: 'Derived from Premium PR #77 research-data.js; requires pedagogical sign-off before publish',
  sourceProvenance: {
    repository: 'Premium',
    commit: 'c7d6504f670e8bced3147474b7bcf08e73e2b44e',
    path: 'premium web/poster/js/research-data.js'
  },
  locales: {
    he: { stages: parseResearchWorksheet(spinResearch.he) },
    ar: { stages: parseResearchWorksheet(spinResearch.ar) }
  },
  rawFormat: 'pipe-delimited-worksheet-v1',
  note: 'Local workspace used spin-off copy; pedagogy audit confirms identical worksheet at Premium #77 path'
});

writeJson('app/modules/content/premium/prompt.json', {
  schemaVersion: 1,
  module: 'prompt',
  program: 'premium',
  approvalNeeded: true,
  approvalNote: 'Poster prompt wizard from Premium #77; local clone missing file — structure taken from spin-off prompt-v2.html per pedagogy cross-reference',
  sourceProvenance: {
    repository: 'Premium',
    commit: 'c7d6504f670e8bced3147474b7bcf08e73e2b44e',
    path: 'premium web/poster/prompt.html'
  },
  wizard: promptStructure,
  imageOutput: {
    steps: 3,
    aspectByProductType: { physical: '1:1', smart: '1:1', app: '9:16', web: '16:9', digital: '16:9' }
  }
});

writeJson('app/modules/content/premium/presentation.json', {
  schemaVersion: 1,
  module: 'presentation',
  program: 'premium',
  approvalNeeded: true,
  approvalNote: 'Premium #77 presentation.html not present in local Premium clone; rules extracted from pedagogy-documented file via spin-off presentation.html variant',
  sourceProvenance: {
    repository: 'Premium',
    commit: 'c7d6504f670e8bced3147474b7bcf08e73e2b44e',
    path: 'premium web/poster/presentation.html'
  },
  framework: 'קתימב״ה',
  rules: stPresentation
});

writeJson('app/modules/content/rokhim-olam/pitch.json', {
  schemaVersion: 1,
  module: 'pitch',
  program: 'rokhim-olam',
  approvalNeeded: false,
  sourceProvenance: {
    repository: 'poster-prompt-pitch',
    commit: 'fa7638920f5ffbb79bfa88f29cb3ff6c0e5b08a7',
    path: 'pitch.html'
  },
  storageKey: 'rokchim-olam-pitch-activity-v1',
  questions: extractPitchQuestions(path.join(ROOT, 'pitch.html'))
});

writeJson('app/modules/content/rokhim-olam/presentation.json', {
  schemaVersion: 1,
  module: 'presentation',
  program: 'rokhim-olam',
  approvalNeeded: false,
  sourceProvenance: {
    repository: 'poster-prompt-pitch',
    commit: 'fa7638920f5ffbb79bfa88f29cb3ff6c0e5b08a7',
    path: 'presentation.html'
  },
  framework: 'קתימב״ה',
  rules: extractPresentationRules(path.join(ROOT, 'presentation.html'))
});

writeJson('app/modules/content/portzot-derech/pitch.json', {
  schemaVersion: 1,
  module: 'pitch',
  program: 'portzot-derech',
  approvalNeeded: false,
  sourceProvenance: {
    repository: 'portzot-derech',
    commit: 'be1eac27c643bcb1a3f0c3b5c1fbe9b36fc5100a',
    path: 'final/pitch-activity.html'
  },
  storageKey: 'portzot-derech-final-pitch-questions-v1',
  questions: extractPitchQuestions('C:\\Users\\idan\\portzot-derech\\final\\pitch-activity.html'),
  gaps: ['Live pitch_questions Supabase overrides not exported']
});

writeJson('app/modules/content/portzot-derech/prompt.json', {
  schemaVersion: 1,
  module: 'prompt',
  program: 'portzot-derech',
  approvalNeeded: false,
  sourceProvenance: {
    repository: 'portzot-derech',
    commit: 'be1eac27c643bcb1a3f0c3b5c1fbe9b36fc5100a',
    paths: [
      'final/image-prompts.html',
      'poster-builder/src/shared/prompt-builder.js',
      'poster-builder/src/products/physical/prompt-template.js'
    ]
  },
  template: {
    builder: 'buildPhysicalPrompts',
    outputs: ['mainPrompt', 'usagePrompt'],
    contentFields: ['projectName', 'description', 'problem', 'audience', 'solution', 'value'],
    promptAnswerFields: [
      'main_whatToSee',
      'main_appearance',
      'main_highlight',
      'main_exclude',
      'usage_action',
      'usage_where',
      'usage_exclude'
    ],
    introLines: ['צרי תמונת מוצר מקצועית עבור פוסטר חקר תלמידות.']
  }
});

// Update spacetech and premium module flags in place
for (const name of ['spacetech', 'premium']) {
  const profilePath = path.join(PROGRAMS, `${name}.json`);
  const profile = JSON.parse(read(profilePath));
  profile.modules = {
    ...profile.modules,
    research: true,
    prompt: true,
    presentation: true,
    pitch: name === 'premium'
  };
  profile.moduleContent = {
    research: `modules/content/${name}/research.json`,
    prompt: `modules/content/${name}/prompt.json`,
    presentation: `modules/content/${name}/presentation.json`,
    ...(name === 'premium'
      ? { pitch: 'modules/content/premium/pitch.json' }
      : {})
  };
  fs.writeFileSync(profilePath, JSON.stringify(profile, null, 2) + '\n');
}

// premium pitch from main legacy pitchpremium if labels exist
const premiumPitchPath = 'C:\\Users\\idan\\Premium\\premium web\\pitchpremium.html';
if (fs.existsSync(premiumPitchPath)) {
  writeJson('app/modules/content/premium/pitch.json', {
    schemaVersion: 1,
    module: 'pitch',
    program: 'premium',
    approvalNeeded: true,
    approvalNote: 'Sourced from Premium main pitchpremium.html; distinct from #77 poster bundle',
    sourceProvenance: {
      repository: 'Premium',
      commit: 'c2d88023aa8922047cd43a44a83639aedb002856',
      path: 'premium web/pitchpremium.html'
    },
    questions: extractPitchQuestions(premiumPitchPath)
  });
}

// registry
const registry = JSON.parse(read(path.join(PROGRAMS, 'registry.json')));
const profiles = {
  spacetech: 'spacetech.json',
  premium: 'premium.json',
  'biomimicry-elementary': 'biomimicry-elementary.json',
  'biomimicry-middle': 'biomimicry-middle.json',
  'portzot-derech': 'portzot-derech.json',
  'artificial-intelligence': 'artificial-intelligence.json',
  'applied-ai': 'applied-ai.json',
  'rokhim-olam': 'rokhim-olam.json'
};
for (const [slug, file] of Object.entries(profiles)) {
  registry[slug].profile = file;
}
writeJson('app/programs/registry.json', registry);

// status doc
const statusMd = `# Program content status (phase 4)

Generated from audited source repos. No invented pedagogical text.

## Sourced profiles

| Program | Gefen | Poster | Research | Prompt | Presentation | Pitch | Profile |
|---------|-------|--------|----------|--------|--------------|-------|---------|
| spacetech | 57651 | yes | yes | yes | yes | no (disabled in source menu) | \`app/programs/spacetech.json\` |
| premium | 960, 52279 | yes | yes* | yes* | yes* | yes* | \`app/programs/premium.json\` |
| rokhim-olam | 46091 | yes (free-form DEFS) | — | — | yes | yes | \`app/programs/rokhim-olam.json\` |
| portzot-derech | 67861 | yes (product-flow) | — | yes | — | yes | \`app/programs/portzot-derech.json\` |

\\*Premium module JSON extracted from #77 paths; \`approvalNeeded: true\` on research/prompt/presentation/pitch content files.

## Awaiting source content

| Program | Gefen | Gap summary |
|---------|-------|-------------|
| biomimicry-elementary | 6089 | No dedicated editor; only cloud DEFAULT_DEFS variant |
| biomimicry-middle | 53828 | No audited question source |
| artificial-intelligence | 9545 | No poster/module repo |
| applied-ai | 53819 | No poster/module repo |

## Module content files

- \`app/modules/content/spacetech/{research,prompt,presentation}.json\` — spin-off @ db846f8a
- \`app/modules/content/premium/{research,prompt,presentation,pitch}.json\` — Premium #77 / main pitch
- \`app/modules/content/rokhim-olam/{pitch,presentation}.json\` — poster-prompt-pitch @ fa763892
- \`app/modules/content/portzot-derech/{pitch,prompt}.json\` — portzot-derech @ be1eac27

## Known gaps (runtime overrides)

- **portzot-derech:** \`poster_schools.questions_config\` and \`pitch_questions\` may override static copy.
- **rokhim-olam:** \`poster_supabase.html\` cloud structure differs from root \`poster.html\` DEFS.
- **premium:** local Premium clone lacks #77 poster subtree; research/prompt/presentation use pedagogy commits and spin-off structural parity where noted in JSON.
`;

fs.mkdirSync(path.join(ROOT, 'docs/phase-4'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs/phase-4/program-content-status.md'), statusMd, 'utf8');

console.log('Phase-4 content generation complete.');