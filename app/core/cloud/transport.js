const { url: project, publishableKey: publicKey } = window.posterCloudConfig;
const program = window.posterProfile.program;

export function newToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function jsonRequest(path, body, bearer, timeout = 20000, onMissingRpc) {
  const response = await fetch(project + path, {
    method: 'POST',
    headers: {
      apikey: publicKey,
      'Content-Type': 'application/json',
      ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
    },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    if (onMissingRpc && response.status === 404
        && (await response.json().catch(() => null))?.code === 'PGRST202') {
      return onMissingRpc();
    }
    throw new Error([401, 403].includes(response.status) ? 'denied' : 'network');
  }
  if (response.status === 204) return null;
  const result = await response.json();
  if (result?.error) throw new Error(result.error);
  return result;
}

// Staff credentials are handled exclusively by the dashboard bridge.
export async function verifyPosterStaff(token) {
  if (typeof token !== 'string' || !token) throw new Error('login');
  const response = await fetch(project + '/auth/v1/user', {
    headers: { apikey: publicKey, Authorization: 'Bearer ' + token },
    cache: 'no-store', signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'login' : 'network');
  const identity = await response.json();
  const result = await jsonRequest('/rest/v1/rpc/get_current_app_user', {}, token);
  const row = Array.isArray(result) ? result.length === 1 ? result[0] : null : result;
  if (!identity?.id || row?.is_active !== true || String(row.auth_user_id || '') !== String(identity.id) ||
      (!['instructor', 'activities_manager', 'admin'].includes(row.role) && !['yes', 'true', '1'].includes(String(row.permissions?.manage_all_posters ?? '').trim().toLowerCase()))) throw new Error('denied');
  return row.role;
}

export function posterRequest(action, params = {}, access = {}) {
  return jsonRequest('/rest/v1/rpc/central_poster', {
    p_action: action,
    p: { ...params, program, ...(access.session ? { session: access.session } : {}) },
  }, access.bearer);
}

// Recheck every time. Never reuse a previous authorization decision.
export async function checkPosterAccess(id, access) {
  const result = await jsonRequest('/rest/v1/rpc/central_poster_check_access', {
    p: { id, program, ...(access.session ? { session: access.session } : {}) },
  }, access.bearer, 20000, async () => {
    // Frontend-first rollout. Never retry a permission or network failure.
    await posterRequest('load', { id }, access);
    return { ok: true };
  });
  if (result?.ok !== true) throw new Error('denied');
}

export function createPosterMedia(id, access, schoolId = null, shared = false) {
  const pending = new Map();
  const downloaded = new Map();
  function request(image, body) {
    const url = new URL(project + '/functions/v1/central-poster-media');
    url.search = new URLSearchParams({ program, ...(shared ? {shared:'1'} : {}), ...(id ? {id} : {}), image, ...(schoolId ? {schoolId:String(schoolId)} : {}) });
    return fetch(url, {
      method: body ? 'PUT' : 'GET',
      headers: {
        apikey: publicKey,
        ...(access.bearer ? { Authorization: 'Bearer ' + access.bearer } : {}),
        ...(access.session ? { 'x-poster-session': access.session } : {}),
        ...(body ? { 'Content-Type': body.type } : {}),
      },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    });
  }
  function upload(dataUrl) {
    if (!pending.has(dataUrl)) {
      const operation = (async () => {
        const blob = await (await fetch(dataUrl)).blob();
        const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())));
        const response = await request(hash, blob);
        if (!response.ok) throw new Error(response.status === 413 || response.status === 415 ? 'image' : 'network');
        downloaded.set(hash, dataUrl);
        return hash;
      })();
      pending.set(dataUrl, operation);
      operation.catch(() => pending.delete(dataUrl));
    }
    return pending.get(dataUrl);
  }
  async function download(hash) {
    if (downloaded.has(hash)) return downloaded.get(hash);
    const response = await request(hash);
    if (!response.ok) throw new Error('network');
    const blob = await response.blob();
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    downloaded.set(hash, dataUrl);
    pending.set(dataUrl, Promise.resolve(hash));
    return dataUrl;
  }
  return { upload, download };
}

export { encodePosterState, decodePosterState } from './poster-media-state.js';

export async function schoolLogoRequest(action, params, access, shared = true) {
  return jsonRequest('/rest/v1/rpc/' + (shared ? 'poster_shared_school_logo' : 'central_poster_school_logo'),
    {p_action:action,p:{...params, program:program}}, access?.bearer);
}

export function sharedPosterLogo(id, access) {
  return jsonRequest('/rest/v1/rpc/poster_shared_school_logo', {
    p_action:'poster_logo', p:{program:program, id, session:access?.session},
  }, access?.bearer, 4500);
}

export function schoolLogoMedia(schoolId, access, posterId = null, shared = false) {
  return createPosterMedia(posterId, access, schoolId, shared);
}

export function endPosterSession(posterId, session) {
  return jsonRequest('/rest/v1/rpc/central_poster_end_session', {
    program_slug: program, poster_id: posterId, session_token: session,
  });
}
