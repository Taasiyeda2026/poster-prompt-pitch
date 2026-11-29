/** Shared group cloud session for SpaceTech modules (sessionStorage only). */

const STORAGE_KEY = 'central_group_session_v1';
const STAFF_KEY = 'central_staff_module_v1';

function readStore(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function writeStore(key, value) {
  sessionStorage.setItem(key, JSON.stringify(value));
}

export function saveGroupSession(session) {
  if (!session?.program || !session?.posterId) return;
  writeStore(STORAGE_KEY, {
    program: session.program,
    posterId: session.posterId,
    session: session.session || null,
    bearer: session.bearer || null,
    code: session.code || '',
    title: session.title || '',
    revision: Number(session.revision) || 0,
    savedAt: Date.now(),
  });
}

export function loadGroupSession(program) {
  const data = readStore(STORAGE_KEY);
  if (!data || data.program !== program) return null;
  if (!data.posterId || !(data.session || data.bearer)) return null;
  return data;
}

export function clearGroupSession(program) {
  const data = readStore(STORAGE_KEY);
  if (data && program && data.program !== program) return;
  sessionStorage.removeItem(STORAGE_KEY);
}

export function saveStaffModuleContext(context) {
  if (!context?.program || !context?.bearer || !context?.posterId) return;
  writeStore(STAFF_KEY, {
    program: context.program,
    posterId: context.posterId,
    bearer: context.bearer,
    title: context.title || '',
    moduleId: context.moduleId || '',
    readOnly: Boolean(context.readOnly),
    savedAt: Date.now(),
  });
}

export function loadStaffModuleContext(program) {
  const data = readStore(STAFF_KEY);
  if (!data || data.program !== program || !data.bearer || !data.posterId) return null;
  return data;
}

export function clearStaffModuleContext(program) {
  const data = readStore(STAFF_KEY);
  if (data && program && data.program !== program) return;
  sessionStorage.removeItem(STAFF_KEY);
}

export function withSessionParams(url, language) {
  const next = new URL(url, location.origin);
  if (language === 'ar') next.searchParams.set('lang', 'ar');
  next.searchParams.set('mode', 'cloud');
  return next.pathname + next.search;
}

export function moduleProgressSummary(modules = {}) {
  const ids = ['research', 'prompt', 'pitch', 'presentation'];
  const out = {};
  for (const id of ids) {
    const entry = modules?.[id];
    const state = entry?.state ?? entry;
    out[id] = Boolean(state && typeof state === 'object' && Object.keys(state).length);
  }
  return out;
}
