/** The elementary project uses independently versioned entries in poster.state.modules. */
import { bindExistingSession, requestCentralPoster, resumeWithCode } from './module-cloud.js';
import { endGroupSession, loadGroupSession } from './group-session.js';

export const BIOMIMICRY_PROGRAM = 'biomimicry-elementary';
export const PROJECT_MODULES = ['research', 'product', 'prompt', 'pitch'];
export const PROJECT_STATUSES = ['not_started', 'in_progress', 'completed'];
const GROUP_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ENTRY_KEY = /^[0-9a-f]{64}$/;

export function parseGroupEntry(code, shortLink, posterHub) {
  const normalized = String(code).trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
  if (/^[1-9][0-9]{5}$/.test(normalized)) return { code: normalized, entry: null };
  if (!/^[0-9]{4}$/.test(normalized)) throw new Error('invalid');
  let link;
  try {
    link = new URL(String(shortLink).trim());
  } catch {
    throw new Error('entry_required');
  }
  const hub = new URL(posterHub);
  const posterPath = hub.pathname.replace(/hub\/$/, '');
  const target = link.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
  if (link.origin !== hub.origin || link.username || link.password ||
      ![hub.pathname, posterPath].includes(target)) throw new Error('entry_required');
  const fragment = new URLSearchParams(link.hash.slice(1));
  const id = fragment.get('group');
  const entryKey = fragment.get('key');
  if (!GROUP_ID.test(id ?? '') || !ENTRY_KEY.test(entryKey ?? '')) throw new Error('entry_required');
  return { code: normalized, entry: { id, entryKey } };
}

export async function openBiomimicryProject({ code, shortLink, posterHub, runtimeUrl } = {}) {
  const options = { runtimeUrl, allowStaff: false };
  if (code == null) return bindExistingSession(BIOMIMICRY_PROGRAM, options);
  const credentials = parseGroupEntry(code, shortLink, posterHub);
  return resumeWithCode(BIOMIMICRY_PROGRAM, credentials.code, credentials.entry, options);
}

export function closeBiomimicryProject() {
  return endGroupSession(BIOMIMICRY_PROGRAM, loadGroupSession(BIOMIMICRY_PROGRAM));
}

/** Navigation is credential-free. The destination authenticates with its own group session. */
export function posterWorkspaceUrl(posterHub, language, moduleId = 'product') {
  const url = new URL(posterHub);
  url.search = '';
  url.hash = '';
  url.searchParams.set('mode', 'cloud');
  if (PROJECT_MODULES.includes(moduleId) || moduleId === 'poster') url.searchParams.set('open', moduleId);
  if (language === 'ar') url.searchParams.set('lang', 'ar');
  return url.href;
}

export function createBiomimicryModuleApi(binding, moduleId) {
  if (binding.access.program !== BIOMIMICRY_PROGRAM || !PROJECT_MODULES.includes(moduleId)) {
    throw new Error('invalid');
  }
  const { access, poster, readOnly, runtime } = binding;
  function request(action, fields = {}) {
    return requestCentralPoster(runtime, action, { id: poster.id, module: moduleId, ...fields },
      access, 'biomimicry_project_module');
  }
  return {
    read: () => request('read'),
    async write({ revision, status, state }) {
      if (readOnly) throw new Error('denied');
      if (!Number.isSafeInteger(revision) || revision < 0 || !PROJECT_STATUSES.includes(status) ||
          !state || typeof state !== 'object' || Array.isArray(state)) throw new Error('invalid');
      return request('save', { revision, status, state });
    },
  };
}

export async function importBiomimicryPoster(binding, values, media) {
  if (binding.access.program !== BIOMIMICRY_PROGRAM || binding.readOnly) throw new Error('denied');
  const response = await fetch(binding.runtime.url + '/rest/v1/rpc/biomimicry_poster_import', {
    method: 'POST',
    headers: {
      apikey: binding.runtime.publishableKey,
      'Content-Type': 'application/json',
      ...(binding.access.bearer ? { Authorization: 'Bearer ' + binding.access.bearer } : {}),
    },
    body: JSON.stringify({ p: {
      program: BIOMIMICRY_PROGRAM, session: binding.access.session ?? null,
      id: binding.poster.id, values, media,
    } }),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error('network');
  const result = await response.json();
  if (result.error) throw new Error(result.error);
  return result;
}

export function saveProjectFeedback(binding, moduleId, text, revision) {
  if (!binding.fromStaff || binding.readOnly || !PROJECT_MODULES.includes(moduleId)) throw new Error('denied');
  return requestCentralPoster(binding.runtime, 'save', {
    id: binding.poster.id, module: moduleId, text, revision,
  }, binding.access, 'biomimicry_project_feedback');
}
