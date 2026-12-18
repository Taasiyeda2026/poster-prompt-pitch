/** Shared group cloud session for poster and course modules. */

const STORAGE_KEY = 'central_group_session_v1';
const STAFF_KEY = 'central_staff_module_v1';
export const GROUP_IDLE_MS = 120 * 60 * 1000;
export const GROUP_IDLE_WARNING_MS = 5 * 60 * 1000;
let idleTimer;
let warningTimer;
let warning;
let watchedProgram;
const revokers = new Map();

// A history snapshot can outlive its authenticated group.
export function recheckGroupPageAfterBack(root) {
  window.addEventListener('pagehide', event => {
    if (event.persisted) {
      root.hidden = true;
      root.style.setProperty('display', 'none', 'important');
    }
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
}

function hideWarning() {
  warning?.remove();
  warning = undefined;
}

function showWarning(failed = false) {
  if (warning || !document.body) return;
  const ar = document.documentElement.lang === 'ar';
  warning = document.createElement('div');
  warning.id = 'group-idle-warning';
  warning.setAttribute('role', 'status');
  Object.assign(warning.style, {position:'fixed', bottom:'1rem', left:'1rem', right:'1rem',
    zIndex:'2147483647', padding:'12px', background:'#fff', color:'#172b4d',
    border:'1px solid #64748b', borderRadius:'8px', boxShadow:'0 4px 20px #0003',
    display:'flex', gap:'12px', alignItems:'center', justifyContent:'space-between'});
  const message = document.createElement('span');
  message.textContent = failed
    ? (ar ? 'لم يكتمل الحفظ. تحققوا من الاتصال وحاولوا مجددًا.' : 'השמירה לא הושלמה. בדקו את החיבור ונסו שוב.')
    : (ar ? 'ستنتهي الجلسة بعد خمس دقائق من عدم النشاط.' : 'החיבור ייסגר בעוד 5 דקות ללא פעילות.');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = ar ? 'متابعة العمل' : 'המשך עבודה';
  button.addEventListener('click', () => touchGroupSession(watchedProgram));
  warning.append(message, button);
  document.body.append(warning);
}

function watchIdle(program, lastActiveAt) {
  watchedProgram = program;
  clearTimeout(idleTimer);
  clearTimeout(warningTimer);
  hideWarning();
  const remaining = Math.max(0, GROUP_IDLE_MS - (Date.now() - lastActiveAt));
  warningTimer = setTimeout(() => showWarning(), Math.max(0, remaining - GROUP_IDLE_WARNING_MS));
  idleTimer = setTimeout(() => {
    const active = readStore(STORAGE_KEY);
    if (active?.program !== program) return;
    if (Date.now() - (active.lastActiveAt ?? active.savedAt) < GROUP_IDLE_MS) {
      watchIdle(program, active.lastActiveAt ?? active.savedAt);
      return;
    }
    if (!window.dispatchEvent(new Event('poster:session-idle', {cancelable:true}))) return;
    document.body.hidden = true;
    void endGroupSession(program, active).finally(() => location.reload());
  }, remaining);
}

export function isGroupIdle(program) {
  const data = readStore(STORAGE_KEY);
  return data?.program === program &&
    Date.now() - (data.lastActiveAt ?? data.savedAt) >= GROUP_IDLE_MS;
}

function touchGroupSession(program) {
  const data = readStore(STORAGE_KEY);
  if (!program || data?.program !== program) return;
  data.lastActiveAt = Date.now();
  writeStore(STORAGE_KEY, data);
  watchIdle(program, data.lastActiveAt);
}

// A failed flush must not silently discard work. Retry after a short grace period.
export function deferGroupIdle(program) {
  const data = readStore(STORAGE_KEY);
  if (data?.program !== program) return;
  data.lastActiveAt = Date.now() - GROUP_IDLE_MS + GROUP_IDLE_WARNING_MS;
  writeStore(STORAGE_KEY, data);
  watchIdle(program, data.lastActiveAt);
  showWarning(true);
}

if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart']) {
    window.addEventListener(type, event => {
      if (warning?.contains(event.target)) return;
      const data = readStore(STORAGE_KEY);
      if (!watchedProgram || data?.program !== watchedProgram) return;
      if (Date.now() - (data.lastActiveAt ?? data.savedAt) >= GROUP_IDLE_MS) return;
      touchGroupSession(watchedProgram);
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
    sandbox: Boolean(session.sandbox || (sameSession && previous?.sandbox)),
    researchWorkspace: Boolean(session.researchWorkspace || (sameSession && previous?.researchWorkspace)),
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
  clearTimeout(warningTimer);
  hideWarning();
}

export function configureGroupRevocation(program, runtime) {
  revokers.set(program, runtime.revoke ?? ((posterId, session) => fetch(runtime.url + '/rest/v1/rpc/central_poster_end_session', {
    method:'POST', cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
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
