/** Shared group cloud session for SpaceTech modules (sessionStorage only). */

const STORAGE_KEY = 'central_group_session_v1';
const STAFF_KEY = 'central_staff_module_v1';
const STAFF_SESSION_KEY = 'central_staff_session_v1';
const RESUME_KEY = 'poster_resume_context_v1';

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

function readProgramStore(key, program) {
  if (typeof program !== 'string' || !program) return null;
  const scoped = readStore(`${key}:${program}`);
  if (scoped?.program === program) return scoped;
  const legacy = readStore(key);
  if (legacy?.program !== program) return null;
  // Upgrade the old single-course record without persisting its clear-text code.
  const { code: _code, ...safe } = legacy;
  writeStore(`${key}:${program}`, safe);
  sessionStorage.removeItem(key);
  return safe;
}

function clearProgramStore(key, program) {
  if (typeof program !== 'string' || !program) return;
  sessionStorage.removeItem(`${key}:${program}`);
  if (readStore(key)?.program === program) sessionStorage.removeItem(key);
}

export function saveGroupSession(session) {
  if (!session?.program || !session?.posterId) return;
  writeStore(`${STORAGE_KEY}:${session.program}`, {
    program: session.program,
    posterId: session.posterId,
    session: session.session || null,
    bearer: session.bearer || null,
    title: session.title || '',
    revision: Number(session.revision) || 0,
    savedAt: Date.now(),
  });
}

export function loadGroupSession(program) {
  const data = readProgramStore(STORAGE_KEY, program);
  if (!data || data.program !== program) return null;
  if (!data.posterId || !(data.session || data.bearer)) return null;
  return data;
}

export function clearGroupSession(program) {
  clearProgramStore(STORAGE_KEY, program);
}

export function saveStaffModuleContext(context) {
  if (!context?.program || !context?.bearer || !context?.posterId) return;
  writeStore(`${STAFF_KEY}:${context.program}`, {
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
  const data = readProgramStore(STAFF_KEY, program);
  if (!data || data.program !== program || !data.bearer || !data.posterId) return null;
  return data;
}

export function clearStaffModuleContext(program) {
  clearProgramStore(STAFF_KEY, program);
}

export function saveStaffSession(bearer) {
  if (typeof bearer !== 'string' || !bearer) return;
  // Verification can silently refresh the JWT. Do not replace the newer
  // token with the caller's original token after verification completes.
  try {
    const decode=token=>JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
    const stored=loadStaffSession()?.bearer,a=decode(bearer),b=decode(stored);
    if(a.sub===b.sub&&a.session_id===b.session_id&&Number(b.exp)>Number(a.exp))return;
  } catch {}
  writeStore(STAFF_SESSION_KEY, { bearer, savedAt: Date.now() });
}

export function loadStaffSession() {
  const data = readStore(STAFF_SESSION_KEY);
  return typeof data?.bearer === 'string' && data.bearer ? data : null;
}

export function clearStaffSession({ requireReauth = false } = {}) {
  sessionStorage.removeItem(STAFF_SESSION_KEY);
  if (requireReauth) sessionStorage.setItem('poster_staff_requires_reauth','1');
}

export function saveResumeContext(program, { posterId, moduleId, language, readOnly = false, actor = 'student' } = {}) {
  if (!program || !posterId) return;
  writeStore(`${RESUME_KEY}:${program}`, {
    program,
    posterId,
    moduleId: typeof moduleId === 'string' ? moduleId : '',
    language: language === 'ar' ? 'ar' : 'he',
    readOnly: Boolean(readOnly),
    actor: actor === 'staff' ? 'staff' : 'student',
    savedAt: Date.now(),
  });
}

export function takeResumeContext(program, posterId) {
  const data = readProgramStore(RESUME_KEY, program);
  if (!data || data.program !== program || data.posterId !== posterId ||
      Date.now() - Number(data.savedAt || 0) > 4 * 60 * 60 * 1000) return null;
  clearProgramStore(RESUME_KEY, program);
  return data;
}

export function peekResumeContext(program) {
  const data = readProgramStore(RESUME_KEY, program);
  if (!data || data.program !== program ||
      Date.now() - Number(data.savedAt || 0) > 4 * 60 * 60 * 1000) return null;
  return data;
}

export function clearResumeContext(program) {
  clearProgramStore(RESUME_KEY, program);
}

export function withSessionParams(url, language) {
  const next = new URL(url, location.origin);
  if (language === 'ar') next.searchParams.set('lang', 'ar');
  next.searchParams.set('mode', 'cloud');
  if(new URLSearchParams(location.search).get('actor')==='staff')next.searchParams.set('actor','staff');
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
