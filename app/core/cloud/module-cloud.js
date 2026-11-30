/** Cloud read/write for module drafts stored under poster.state.modules. */

import {
  loadGroupSession,
  loadStaffModuleContext,
  saveGroupSession,
  moduleProgressSummary,
} from './group-session.js';
import { resolveStaffBearer } from './dashboard-login.js';
import { retainLockedSession } from './retained-session.js';

function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function newSessionToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

async function loadRuntime(program) {
  if (program === 'spacetech') {
    const { posterRequest } = await import('../../spacetech/poster-cloud.js');
    return { request: posterRequest };
  }
  const response = await fetch('cloud-runtime.json', { cache: 'no-store' });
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

async function rpc(runtime, action, params, access) {
  if (access.bearer) access.bearer = await resolveStaffBearer(access.bearer);
  if (runtime.request) return runtime.request(action, params, access);
  const response = await fetch(`${runtime.url}/rest/v1/rpc/central_poster`, {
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

export async function resumeWithCode(program, code) {
  const runtime = await loadRuntime(program);
  const session = newSessionToken();
  const poster = await rpc(runtime, 'resume', { code }, { program, session });
  const loaded = await rpc(runtime, 'load', { id: poster.id }, { program, session });
  const state = normalizeState(loaded.state);
  const title = state.values?.['poster-project'] || poster.title || '';
  saveGroupSession({
    program,
    posterId: poster.id,
    retainLockedWork(onResume,getLanguage) {
      return retainLockedSession({
        program:access.program,posterId:poster.id,access,getLanguage,onResume,
        request:(action,params,next)=>rpc(runtime,action,params,next),
      });
    },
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

export async function bindExistingSession(program, { allowStaff = true, requireStaff = false } = {}) {
  const staff = allowStaff ? loadStaffModuleContext(program) : null;
  if(requireStaff&&!staff)throw new Error('login');
  const group = loadGroupSession(program);
  const context = staff || group;
  if (!context) return null;
  const runtime = await loadRuntime(program);
  const access = {
    program,
    session: context.session || null,
    bearer: context.bearer || null,
  };
  const loaded = await rpc(runtime, 'load', { id: context.posterId }, access);
  const state = normalizeState(loaded.state);
  const title = state.values?.['poster-project'] || context.title || loaded.title || '';
  if (!staff) {
    saveGroupSession({
      program,
      posterId: context.posterId,
      session: context.session,
      bearer: context.bearer,
      code: context.code || loaded.code || '',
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

export function createModuleCloudApi({ runtime, access, poster, moduleId, readOnly = false }) {
  let revision = poster.revision;
  let state = normalizeState(poster.state);
  const pendingWrites = new Map();

  async function refresh() {
    const loaded = await rpc(runtime, 'load', { id: poster.id }, access);
    revision = loaded.revision;
    state = normalizeState(loaded.state);
    return loaded;
  }

  return {
    posterId: poster.id,
    groupTitle: poster.title || state.values?.['poster-project'] || '',
    code: poster.code || '',
    readOnly,
    sessionRequest(action) { return rpc(runtime,action,{id:poster.id},access); },
    progress: () => moduleProgressSummary(state.modules),
    async readModule() {
      await refresh();
      const entry = state.modules?.[moduleId];
      return entry?.state ?? entry ?? null;
    },
    async writeModule(moduleState) {
      if (readOnly) throw new Error('denied');
      await refresh();
      const next = normalizeState(state);
      next.modules = {
        ...(next.modules || {}),
        [moduleId]: { state: moduleState, updatedAt: new Date().toISOString() },
      };
      pendingWrites.set(moduleId, structuredClone(moduleState));
      try {
        const saved = await rpc(runtime, 'save', {
          id: poster.id,
          revision,
          state: next,
        }, access);
        revision = saved.revision;
        state = next;
        pendingWrites.delete(moduleId);
        if (!access.bearer) {
          saveGroupSession({
            program: access.program,
            posterId: poster.id,
            session: access.session,
            title: next.values?.['poster-project'] || poster.title || '',
            revision,
          });
        }
        return saved;
      } catch (error) {
        throw error;
      }
    },
    async flushPending() {
      for (const [id, snapshot] of pendingWrites) {
        if (id === moduleId) await this.writeModule(snapshot);
      }
      return pendingWrites.size === 0;
    },
    async readPosterValues() {
      await refresh();
      return state.values || {};
    },
  };
}
