/** Cloud read/write for module drafts stored under poster.state.modules. */

import {
  loadGroupSession,
  configureGroupRevocation,
  loadStaffModuleContext,
  saveGroupSession,
  moduleProgressSummary,
} from './group-session.js';
import { contentKey, sameContent } from './request-savings.js';

function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function newSessionToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

async function loadRuntime(program, runtimeUrl = 'cloud-runtime.json') {
  if (program === 'spacetech') {
    const { posterRequest, endPosterSession } = await import('../../spacetech/poster-cloud.js');
    return { request: posterRequest, revoke: endPosterSession };
  }
  const response = await fetch(runtimeUrl, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('network');
  const config = await response.json();
  if (typeof config?.url !== 'string' || typeof config?.publishableKey !== 'string') {
    throw new Error('invalid');
  }
  return {
    url: config.url.replace(/\/$/, ''),
    publishableKey: config.publishableKey,
  };
}

export async function requestCentralPoster(runtime, action, params, access, endpoint = 'central_poster') {
  if (runtime.request && endpoint === 'central_poster') return runtime.request(action, params, access);
  const response = await fetch(`${runtime.url}/rest/v1/rpc/${endpoint}`, {
    method: 'POST',
    headers: {
      apikey: runtime.publishableKey,
      'Content-Type': 'application/json',
      ...(access.bearer ? { Authorization: `Bearer ${access.bearer}` } : {}),
    },
    body: JSON.stringify({
      p_action: action,
      p: {
        ...params,
        program: access.program,
        ...(access.session ? { session: access.session } : {}),
      },
    }),
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    throw new Error([401, 403].includes(response.status) ? 'denied' : 'network');
  }
  const result = await response.json();
  if (result?.error) throw new Error(result.error);
  return result;
}

function normalizeState(state) {
  const base = state && typeof state === 'object' ? structuredClone(state) : {};
  if (!base.values || typeof base.values !== 'object') base.values = {};
  if (!base.media || typeof base.media !== 'object') base.media = {};
  if (!base.modules || typeof base.modules !== 'object') base.modules = {};
  return base;
}

export async function resumeWithCode(program, code, entry = null, { runtimeUrl } = {}) {
  const runtime = await loadRuntime(program, runtimeUrl);
  configureGroupRevocation(program, runtime);
  const session = newSessionToken();
  const poster = await requestCentralPoster(runtime, entry ? 'resume_short' : 'resume', { ...entry, code }, { program, session });
  const loaded = await requestCentralPoster(runtime, 'load', { id: poster.id }, { program, session });
  const state = normalizeState(loaded.state);
  const title = state.values?.['poster-project'] || poster.title || '';
  saveGroupSession({
    program,
    posterId: poster.id,
    session,
    code: poster.code || code,
    title,
    revision: loaded.revision ?? poster.revision,
  });
  return {
    runtime,
    access: { program, session },
    poster: { ...poster, ...loaded, state, title },
  };
}

export async function bindExistingSession(program, { allowStaff = true, runtimeUrl } = {}) {
  const staff = allowStaff ? loadStaffModuleContext(program) : null;
  const group = loadGroupSession(program);
  const context = staff || group;
  if (!context) return null;
  const runtime = await loadRuntime(program, runtimeUrl);
  configureGroupRevocation(program, runtime);
  const access = {
    program,
    session: context.session || null,
    bearer: context.bearer || null,
  };
  const loaded = await requestCentralPoster(runtime, 'load', { id: context.posterId }, access);
  const state = normalizeState(loaded.state);
  const title = state.values?.['poster-project'] || context.title || loaded.title || '';
  if (!staff) {
    saveGroupSession({
      program,
      posterId: context.posterId,
      session: context.session,
      bearer: context.bearer,
      code: context.code || loaded.code || '',
      sandbox: Boolean(context.sandbox || loaded.sandbox),
      title,
      revision: loaded.revision,
    });
  }
  return {
    runtime,
    access,
    poster: { ...loaded, state, title },
    readOnly: Boolean(staff?.readOnly || loaded.archived),
    fromStaff: Boolean(staff),
  };
}

function moduleSnapshot(entry) {
  return JSON.stringify(entry ?? null, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
}

export function createModuleCloudApi({ runtime, access, poster, moduleId, readOnly = false }) {
  let revision = poster.revision;
  let state = normalizeState(poster.state);
  let baseline = moduleSnapshot(state.modules?.[moduleId]);
  // Content known to be stored; null before the first read and after any failed write.
  let acknowledged = null;
  let writing = 0;
  const storedKey = entry => access.program !== 'biomimicry-elementary' && entry && typeof entry === 'object' &&
    Object.keys(entry).every(key => key === 'state' || key === 'updatedAt') ? contentKey(entry.state) : null;

  async function refresh() {
    const loaded = await requestCentralPoster(runtime, 'load', { id: poster.id }, access);
    revision = loaded.revision;
    state = normalizeState(loaded.state);
    return loaded;
  }

  return {
    posterId: poster.id,
    groupTitle: poster.title || state.values?.['poster-project'] || '',
    code: poster.code || '',
    readOnly,
    progress: () => moduleProgressSummary(state.modules),
    async readModule() {
      await refresh();
      const entry = state.modules?.[moduleId];
      baseline = moduleSnapshot(entry);
      acknowledged = writing ? null : storedKey(entry);
      return entry?.state ?? entry ?? null;
    },
    async writeModule(moduleState) {
      if (readOnly) throw new Error('denied');
      const sent = storedKey({ state: moduleState });
      if (!writing && sameContent(acknowledged, sent) &&
          sameContent(sent, storedKey(state.modules?.[moduleId]))) return { id: poster.id, revision };
      acknowledged = null;
      const alone = writing++ === 0;
      try {
        const saved = await store(moduleState);
        if (alone && writing === 1 && Number.isSafeInteger(saved?.revision)) acknowledged = sent;
        return saved;
      } finally {
        writing--;
      }
    },
    async readPosterValues() {
      await refresh();
      return state.values || {};
    },
  };

  async function store(moduleState) {
    await refresh();
    // A refresh can merge unrelated poster edits, never another group's
    // newer answers to the same module.
    if (moduleSnapshot(state.modules?.[moduleId]) !== baseline) throw Error('conflict');
    const next = normalizeState(state);
    next.modules = {
      ...(next.modules || {}),
      [moduleId]: { state: moduleState, updatedAt: new Date().toISOString() },
    };
    const saved = await requestCentralPoster(runtime, 'save', {
      id: poster.id,
      revision,
      state: next,
    }, access);
    revision = saved.revision;
    state = next;
    baseline = moduleSnapshot(next.modules[moduleId]);
    if (!access.bearer) {
      saveGroupSession({
        program: access.program,
        posterId: poster.id,
        session: access.session,
        code: poster.code,
        title: next.values?.['poster-project'] || poster.title || '',
        revision,
      });
    }
    return saved;
  }
}
