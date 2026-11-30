import { loadStaffSession, saveStaffSession } from './group-session.js';

const DEFAULT_BRIDGE = 'https://taasiyeda2026.github.io/dashboard_system/central-poster-bridge.html';
let refreshing;
function claims(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))); }
  catch { return null; }
}
export function staffSessionScope(token) {
  const payload = claims(token);
  return payload?.sub && payload?.session_id ? `staff:${payload.sub}:${payload.session_id}` : 'staff';
}
function bridgeUrl(win, random, { silent = false, forceReauth = false } = {}) {
  const url = new URL(win.posterCloudConfig?.dashboardBridge || DEFAULT_BRIDGE);
  const state = Array.from(random.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
  url.search = new URLSearchParams({ origin:win.location.origin, return:win.location.pathname, state });
  if (silent) url.searchParams.set('silent','1');
  if (forceReauth) url.searchParams.set('reauth','1');
  return {url,state};
}
function receiveSession({ win, target, url, state, timeoutMs, cleanup, persist = true }) {
  return new Promise((resolve,reject) => {
    let timer;
    const finish = (error,token) => {
      win.removeEventListener('message',receive);
      clearTimeout(timer);
      cleanup();
      if (error) reject(Error(error));
      else { if(persist)saveStaffSession(token); resolve(token); }
    };
    const receive = event => {
      if (event.origin !== url.origin || event.source !== target ||
          event.data?.type !== 'central-poster:session' || event.data?.state !== state) return;
      if (event.data.error || typeof event.data.access_token !== 'string' || !event.data.access_token) {
        finish('login'); return;
      }
      finish(null,event.data.access_token);
    };
    win.addEventListener('message',receive);
    timer = setTimeout(() => finish('popup_timeout'),timeoutMs);
  });
}

// Interactive sign-in still belongs entirely to the existing dashboard.
export function dashboardLogin({ win = window, random = crypto, timeoutMs = 180000, forceReauth = sessionStorage.getItem('poster_staff_requires_reauth') === '1' } = {}) {
  const {url,state} = bridgeUrl(win,random,{forceReauth});
  const popup = win.open(url.href,'central-poster-dashboard-login','popup,width=580,height=760');
  if (!popup) return Promise.reject(Error('popup_blocked'));
  return receiveSession({win,target:popup,url,state,timeoutMs,cleanup:()=>{try{popup.close();}catch{}}})
    .then(token => { sessionStorage.removeItem('poster_staff_requires_reauth'); return token; });
}

// Refresh tokens never leave the dashboard. An origin/source/nonce-checked
// iframe requests a fresh access token without displaying a login form.
export async function resolveStaffBearer(token) {
  if (sessionStorage.getItem('poster_staff_requires_reauth') === '1') throw Error('login');
  const payload = claims(token);
  if (!payload?.exp) return token; // Synthetic fixtures; the server still verifies credentials.
  const saved = loadStaffSession()?.bearer;
  const newer = saved && claims(saved);
  if (newer?.sub === payload.sub && newer?.session_id === payload.session_id &&
      newer.exp * 1000 > Date.now() + 60000) return saved;
  if (payload.exp * 1000 > Date.now() + 60000) return token;
  if (!refreshing) {
    refreshing = (async () => {
      const {url,state} = bridgeUrl(window,crypto,{silent:true});
      const frame = document.createElement('iframe');
      frame.hidden = true;
      frame.setAttribute('aria-hidden','true');
      frame.src = url.href;
      document.body.append(frame);
      return receiveSession({win:window,target:frame.contentWindow,url,state,timeoutMs:20000,persist:false,cleanup:()=>frame.remove()});
    })().finally(()=>{refreshing=null;});
  }
  const next = await refreshing;
  const identity = claims(next);
  if (!identity || identity.sub !== payload.sub || identity.session_id !== payload.session_id) throw Error('login');
  saveStaffSession(next);
  return next;
}
