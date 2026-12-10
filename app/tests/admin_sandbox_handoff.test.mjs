import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { openSandboxCourse, receiveSandboxHandoff } from '../core/cloud/sandbox-handoff.js';
import { clearGroupSession, loadGroupSession } from '../core/cloud/group-session.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const storage = new Map();
globalThis.sessionStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key),
};
globalThis.document = { baseURI: 'https://taasiyeda2026.github.io/poster-prompt-pitch/app/' };

const posterId = '00000000-0000-4000-8000-000000000099';
const session = 'a'.repeat(64);
const parentListeners = new Set();
const childListeners = new Set();
let openedUrl = '';

const parentWin = {
  location: { origin: 'https://taasiyeda2026.github.io', pathname: '/poster-prompt-pitch/app/' },
  addEventListener: (type, fn) => { if (type === 'message') parentListeners.add(fn); },
  removeEventListener: (type, fn) => { if (type === 'message') parentListeners.delete(fn); },
  postMessage(data, origin) {
    assert.equal(origin, 'https://taasiyeda2026.github.io');
    for (const fn of [...parentListeners]) {
      fn({ origin, source: childWin, data });
    }
  },
  open(href) {
    openedUrl = href;
    childWin.location = new URL(href);
    return childWin;
  },
};

const childWin = {
  opener: parentWin,
  location: null,
  history: {
    replaceState(_state, _title, nextUrl) {
      childWin.location = new URL(nextUrl);
    },
  },
  addEventListener: (type, fn) => { if (type === 'message') childListeners.add(fn); },
  removeEventListener: (type, fn) => { if (type === 'message') childListeners.delete(fn); },
  postMessage(data, origin) {
    assert.equal(origin, 'https://taasiyeda2026.github.io');
    for (const fn of [...childListeners]) {
      fn({ origin, source: parentWin, data });
    }
  },
};

openSandboxCourse('portzot-derech', 'he', { posterId, session, title: 'בדיקה', revision: 2 }, parentWin);
assert.ok(openedUrl.includes('/portzot-derech/hub/?'), 'opens course hub');
assert.equal(openedUrl.includes(session), false, 'session token must never appear in URL');
assert.equal(openedUrl.includes(posterId), false, 'posterId must never appear in URL');

const received = await receiveSandboxHandoff('portzot-derech', childWin);
assert.equal(received?.program, 'portzot-derech');
assert.equal(received?.posterId, posterId);
assert.equal(received?.session, session);
assert.equal(received?.sandbox, true);
assert.equal(childWin.location.searchParams.has('sandboxHandoff'), false, 'nonce stripped from URL');

const stored = loadGroupSession('portzot-derech');
assert.equal(stored?.sandbox, true);
assert.equal(stored?.session, session);
assert.equal(stored?.code, 'SANDBOX');

// Reject mismatched program or wrong opener path.
const evilWin = {
  ...childWin,
  opener: { location: { origin: 'https://taasiyeda2026.github.io', pathname: '/other-repo/' } },
  location: new URL('https://taasiyeda2026.github.io/poster-prompt-pitch/app/premium/hub/?sandboxHandoff=' + 'b'.repeat(64)),
};
assert.equal(await receiveSandboxHandoff('premium', evilWin), null, 'rejects handoff from another repository');
clearGroupSession('portzot-derech');

console.log('PASS sandbox handoff keeps tokens out of URLs, validates origin/path/nonce and stores sandbox session');
