/** Secure in-memory handoff and visual indicator for Admin Sandbox sessions. */

import { loadGroupSession, saveGroupSession } from './group-session.js';

const posterIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const tokenPattern = /^[a-f0-9]{64}$/;
const programPattern = /^[a-z][a-z0-9-]{0,63}$/;

function randomNonce() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function sanitizePayload(data, sandbox = true) {
  if (!data || typeof data !== 'object') return null;
  if (!programPattern.test(data.program ?? '') || !posterIdPattern.test(data.posterId ?? '') || !tokenPattern.test(data.session ?? '')) {
    return null;
  }
  return {
    program: data.program,
    posterId: data.posterId,
    session: data.session,
    code: sandbox ? 'SANDBOX' : '',
    sandbox,
    title: typeof data.title === 'string' ? data.title.slice(0, 120) : '',
    revision: Number.isFinite(Number(data.revision)) ? Number(data.revision) : 0,
  };
}

/** Open a course workspace in sandbox mode via single-use postMessage handoff (no tokens in URL). */
export function openSandboxCourse(program, language, payload, win = window) {
  const clean = sanitizePayload({ ...payload, program });
  if (!clean) throw new Error('invalid');
  const nonce = randomNonce();
  const url = new URL('./' + program + '/hub/', document.baseURI);
  const params = new URLSearchParams({
    mode: 'cloud',
    lang: language === 'ar' ? 'ar' : 'he',
    sandboxHandoff: nonce,
  });
  url.search = params;

  let child;
  let timer;
  const cleanup = () => {
    win.removeEventListener('message', receive);
    clearTimeout(timer);
  };
  const receive = event => {
    if (event.origin !== win.location.origin || event.source !== child ||
        event.data?.type !== 'poster-sandbox:ready' || event.data?.state !== nonce) return;
    try {
      if (child.location.pathname !== url.pathname) return;
    } catch {
      return;
    }
    child.postMessage({
      type: 'poster-sandbox:session',
      state: nonce,
      payload: clean,
    }, win.location.origin);
    cleanup();
  };
  win.addEventListener('message', receive);
  child = win.open(url.href, '_blank');
  if (!child) {
    cleanup();
    throw new Error('popup_blocked');
  }
  timer = setTimeout(cleanup, 30000);
  return child;
}

/** Receive single-use sandbox session handoff in a course hub page. */
export function receiveSandboxHandoff(expectedProgram, win = window) {
  const url = new URL(win.location.href);
  const nonce = url.searchParams.get('sandboxHandoff');
  const parent = win.opener;
  if (!tokenPattern.test(nonce ?? '') || !parent) return Promise.resolve(null);
  const match = url.pathname.match(/^(.*\/app\/)([a-z][a-z0-9-]{0,63})\/hub\/(?:index\.html)?$/);
  if (!match || (expectedProgram && match[2] !== expectedProgram)) return Promise.resolve(null);
  const base = match[1];
  try {
    if (parent.location.origin !== url.origin || ![base, base + 'index.html'].includes(parent.location.pathname)) {
      return Promise.resolve(null);
    }
  } catch {
    return Promise.resolve(null);
  }
  url.searchParams.delete('sandboxHandoff');
  win.history.replaceState(null, '', url);
  return new Promise(resolve => {
    let timer;
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      win.removeEventListener('message', receive);
      resolve(result);
    };
    const receive = event => {
      if (event.origin !== url.origin || event.source !== parent ||
          event.data?.type !== 'poster-sandbox:session' || event.data?.state !== nonce) return;
      const clean = sanitizePayload(event.data.payload);
      if (clean && (!expectedProgram || clean.program === expectedProgram)) {
        saveGroupSession(clean);
        finish(clean);
      } else {
        finish(null);
      }
    };
    win.addEventListener('message', receive);
    timer = setTimeout(() => finish(null), 5000);
    parent.postMessage({ type: 'poster-sandbox:ready', state: nonce }, url.origin);
  });
}

/** Hand off the current student session only to the configured research page. */
export function openBiomimicryResearch(targetUrl, sessionData, flush, win = window) {
  return openCourseActivity('biomimicry-elementary', targetUrl, sessionData, flush, win);
}

export function openPortzotActivity(targetUrl, sessionData, flush, win = window) {
  const url = new URL(targetUrl);
  if (url.origin !== 'https://portzot-derech.org' ||
      !['/poster-builder/', '/steps/prd-card.html'].includes(url.pathname) ||
      sessionData?.program !== 'portzot-derech' || sessionData.sandbox) throw Error('invalid');
  return openCourseActivity('portzot-derech', url, sessionData, flush, win);
}

function openCourseActivity(program, targetUrl, sessionData, flush, win) {
  const clean = sanitizePayload({ ...sessionData, program }, Boolean(sessionData?.sandbox));
  if (!clean) throw new Error('invalid');
  const destination = new URL(targetUrl);
  const nonce = randomNonce();
  const channel = clean.sandbox ? 'poster-sandbox' : 'poster-group';
  destination.searchParams.set(clean.sandbox ? 'sandboxHandoff' : 'groupHandoff', nonce);
  let child;
  let timer;
  const cleanup = () => {
    win.removeEventListener('message', receive);
    clearTimeout(timer);
  };
  const receive = async event => {
    if (event.origin !== destination.origin || event.source !== child ||
        event.data?.type !== channel + ':ready' || event.data?.state !== nonce) return;
    cleanup();
    let payload = null;
    try {
      if (await flush?.() !== false) {
        const active = loadGroupSession(program);
        if (active?.session === clean.session && active.posterId === clean.posterId) payload = clean;
      }
    } catch {
      // The receiving page falls back to its normal entry on a failed save or an expired session.
    }
    child.postMessage({ type: channel + ':session', state: nonce, payload }, destination.origin);
  };
  win.addEventListener('message', receive);
  child = win.open(destination.href, '_blank');
  if (!child) {
    cleanup();
    throw new Error('popup_blocked');
  }
  timer = setTimeout(cleanup, 30000);
  return child;
}

/** Render a persistent, non-printing indicator banner whenever sandbox mode is active. */
export function mountSandboxBanner(language = 'he') {
  if (typeof document === 'undefined' || !document.body) return null;
  const ar = language === 'ar';
  let style = document.getElementById('poster-sandbox-banner-style');
  if (!style) {
    style = document.createElement('style');
    style.id = 'poster-sandbox-banner-style';
    style.textContent = `
      #poster-sandbox-banner{
        display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;
        padding:6px 14px;background:#fef3c7;color:#78350f;border-bottom:1px solid #f59e0b;
        font-family:Heebo,Arial,sans-serif;font-size:.84rem;font-weight:700;text-align:center;
        direction:rtl;position:relative;z-index:1200;
      }
      #poster-sandbox-banner .sandbox-pill{
        display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;
        background:#b45309;color:#fff;font-size:.76rem;font-weight:800;letter-spacing:.01em;
      }
      @media print{#poster-sandbox-banner{display:none!important}}
    `;
    document.head.append(style);
  }
  let banner = document.getElementById('poster-sandbox-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'poster-sandbox-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    document.body.prepend(banner);
  }
  banner.lang = ar ? 'ar' : 'he';
  const pill = document.createElement('span');
  pill.className = 'sandbox-pill';
  pill.textContent = ar ? 'بيئة اختبار' : 'סביבת בדיקה';
  const text = document.createElement('span');
  text.textContent = ar
    ? 'مجموعة اختبار معزولة للمسؤول — البيانات لا تظهر في التقارير أو لدى المرشدين'
    : 'קבוצת בדיקה מבודדת למנהל המערכת — הנתונים אינם מופיעים בדוחות או אצל מדריכים';
  banner.replaceChildren(pill, text);
  return banner;
}

export function removeSandboxBanner() {
  document.getElementById('poster-sandbox-banner')?.remove();
}
