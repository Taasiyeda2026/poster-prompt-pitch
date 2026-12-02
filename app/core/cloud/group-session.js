/** Shared group cloud session for poster and course modules. */

const STORAGE_KEY = 'central_group_session_v1';
const STAFF_KEY = 'central_staff_module_v1';
export const GROUP_IDLE_MS = 15 * 60 * 1000;
let idleTimer;
let watchedProgram;
const revokers = new Map();

function watchIdle(program, lastActiveAt) {
  watchedProgram = program;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!window.dispatchEvent(new Event('poster:session-idle', {cancelable:true}))) return;
    const active = readStore(STORAGE_KEY);
    document.body.hidden = true;
    void endGroupSession(program, active?.program === program ? active : null)
      .finally(() => location.reload());
  }, Math.max(0, GROUP_IDLE_MS - (Date.now() - lastActiveAt)));
}

if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'keydown', 'input']) {
    window.addEventListener(type, () => {
      const data = readStore(STORAGE_KEY);
      if (!watchedProgram || data?.program !== watchedProgram) return;
      const now = Date.now();
      if (now - (data.lastActiveAt ?? data.savedAt) >= GROUP_IDLE_MS) return;
      data.lastActiveAt = now;
      writeStore(STORAGE_KEY, data);
      watchIdle(data.program, now);
    }, {passive:true});
  }
}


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
  const previous = readStore(STORAGE_KEY);
  const sameSession = previous?.program === session.program && previous.posterId === session.posterId
    && previous.session === (session.session || null) && previous.bearer === (session.bearer || null);
  const lastActiveAt = sameSession ? previous.lastActiveAt ?? previous.savedAt : Date.now();
  writeStore(STORAGE_KEY, {
    lastActiveAt,
    program: session.program,
    posterId: session.posterId,
    session: session.session || null,
    bearer: session.bearer || null,
    code: session.code || '',
    title: session.title || '',
    revision: Number(session.revision) || 0,
    savedAt: Date.now(),
  });
  watchIdle(session.program, lastActiveAt);
}

export function loadGroupSession(program) {
  const data = readStore(STORAGE_KEY);
  if (!data || data.program !== program) return null;
  if (!data.posterId || !(data.session || data.bearer)) return null;
  const lastActiveAt = data.lastActiveAt ?? data.savedAt;
  if (!Number.isFinite(lastActiveAt) || Date.now() - lastActiveAt >= GROUP_IDLE_MS) {
    clearGroupSession(program);
    return null;
  }
  watchIdle(program, lastActiveAt);
  return data;
}

export function clearGroupSession(program) {
  const data = readStore(STORAGE_KEY);
  if (data && program && data.program !== program) return;
  sessionStorage.removeItem(STORAGE_KEY);
  watchedProgram = undefined;
  clearTimeout(idleTimer);
}

export function configureGroupRevocation(program, runtime) {
  revokers.set(program, runtime.revoke ?? ((posterId, session) => fetch(runtime.url + '/rest/v1/rpc/central_poster_end_session', {
    method:'POST', cache:'no-store',
    headers:{apikey:runtime.publishableKey, 'Content-Type':'application/json'},
    body:JSON.stringify({program_slug:program, poster_id:posterId, session_token:session}),
  })));
}

export async function endGroupSession(program, active, revoke = revokers.get(program)) {
  clearGroupSession(program);
  if (!active?.session || !revoke) return;
  await Promise.race([
    revoke(active.posterId, active.session).catch(() => {}),
    new Promise(resolve => setTimeout(resolve, 1500)),
  ]);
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
