/** Shared module contract helpers and draft I/O for central modules. */

import { appBasePath, moduleUrl } from '../core/base-path.js';

export const MODULE_IDS = ['research', 'product', 'prompt', 'poster', 'pitch', 'presentation'];

export const MODULE_LABELS = {
  poster: { he: 'פוסטר', ar: 'ملصق' },
  research: { he: 'שאלות חקר', ar: 'أسئلة البحث' },
  product: { he: 'הגדרת המוצר', ar: 'تحديد المنتج' },
  prompt: { he: 'פרומפט', ar: 'الموجّه' },
  presentation: { he: 'פרזנטציה', ar: 'عرض الشرائح' },
  pitch: { he: 'פיץ׳', ar: 'العرض الموجز' },
};

export function approvedReturnPath(path) {
  const home = appBasePath();
  if (!path || typeof path !== 'string') return home;
  const normalized = path.trim();
  if (
    normalized === '/app/' ||
    normalized === '/app' ||
    normalized === '/app/index.html' ||
    normalized === '../' ||
    normalized === '../../' ||
    normalized === home ||
    normalized === `${home}index.html` ||
    normalized.endsWith('/app/')
  ) {
    return home;
  }
  return home;
}

export function enabledModules(profile) {
  const flags = profile?.modules ?? {};
  return MODULE_IDS.filter(id => flags[id]);
}

export function modulePath(program, moduleId) {
  return moduleUrl(program, moduleId);
}

export function defaultContentPath(program, moduleId) {
  return `modules/content/${program}/${moduleId}.json`;
}

export function resolveContentRef(profile, moduleId) {
  return profile?.moduleContent?.[moduleId] ?? defaultContentPath(programFromProfile(profile), moduleId);
}

function programFromProfile(profile) {
  return profile?.program ?? '';
}

export async function loadModuleContent(profile, moduleId) {
  const path = resolveContentRef(profile, moduleId);
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

export function assertContract(moduleImpl, name) {
  for (const key of ['validate', 'mount', 'serialize', 'restore', 'renderPrint']) {
    if (typeof moduleImpl?.[key] !== 'function') {
      throw new Error(`Module ${name} missing contract method: ${key}`);
    }
  }
}

export async function validateContent(content) {
  if (content == null) return { ok: true, missing: true };
  if (typeof content !== 'object') return { ok: false, error: 'content must be an object' };
  if (content.schemaVersion != null && content.schemaVersion !== 1) {
    return { ok: false, error: 'unsupported schemaVersion' };
  }
  return { ok: true, missing: false };
}

export function createDraftStore(program, moduleId, posterId) {
  const draftKey = [program, moduleId, posterId].filter(Boolean).join(':');
  return {
    async read() {
      await import('../core/drafts.js');
      return window.posterDrafts.read(`module:${draftKey}`);
    },
    async write(state) {
      await import('../core/drafts.js');
      return window.posterDrafts.write(`module:${draftKey}`, {
        module: moduleId,
        program,
        state,
        savedAt: Date.now(),
      });
    },
  };
}

// Never fall back to device-wide drafts when a group or staff session is active.
export function createModuleStore(program, moduleId, cloud) {
  if (!cloud) return createDraftStore(program, moduleId);
  let pending = Promise.resolve();
  return {
    async read() {
      const state = await cloud.readModule();
      return state == null ? null : { state };
    },
    write(state) {
      if (cloud.readOnly) return Promise.reject(new Error('Read-only poster'));
      const snapshot = structuredClone(state);
      const write = pending.then(async () => {
        await cloud.writeModule(snapshot);
        return true;
      });
      pending = write.catch(() => {});
      return write;
    },
  };
}

export async function modulePosterValues(program, cloud) {
  return cloud ? (await cloud.readPosterValues()) ?? {} : posterFieldValues(await readPosterDraft(program));
}

export async function readPosterDraft(program) {
  await import('../core/drafts.js');
  const draft = await window.posterDrafts.read(`${program}:synthetic`);
  return draft?.state ?? draft ?? null;
}

export function posterFieldValues(draft) {
  if (!draft || typeof draft !== 'object') return {};
  const answers = draft.values ?? draft.answers ?? draft.fields ?? draft;
  if (typeof answers !== 'object') return {};
  const skip = new Set(['participants', 'students', 'theme', 'background', 'images']);
  const out = {};
  for (const [key, value] of Object.entries(answers)) {
    if (skip.has(key) || typeof value === 'object') continue;
    if (typeof value === 'string') out[key] = value;
  }
  return out;
}

export function element(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of children) {
    if (child == null) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

export function labelFor(entry, language) {
  if (!entry) return '';
  if (typeof entry === 'string') return entry;
  return entry[language] ?? entry.he ?? entry.en ?? Object.values(entry)[0] ?? '';
}

/** Normalize research content that ships as locales.*.stages into sections[]. */
export function normalizeResearchSections(content, language = 'he') {
  if (content?.sections?.length) return content.sections;
  const locale = content?.locales?.[language] ?? content?.locales?.he;
  const stages = locale?.stages;
  if (!Array.isArray(stages)) return null;
  return stages.map((stage, index) => ({
    id: String(stage.id ?? `stage-${index + 1}`),
    title: stage.title,
    intro: stage.intro,
    questions: (stage.questions ?? []).map((q, qIndex) => ({
      id: String(q.id ?? q.number ?? `q-${index + 1}-${qIndex + 1}`),
      label: q.label,
      prompt: q.prompt,
      kind: q.kind,
      options: q.options,
      maxLength: q.maxLength ?? 2000,
      mapToPoster: q.mapToPoster,
    })),
  }));
}
