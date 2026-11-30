import assert from 'node:assert/strict';
import { openManagement } from '../core/cloud/management-handoff.js';

const origin = 'https://example.test';
const messages = [];
const listeners = new Map();
const child = {
  location: { pathname: '' },
  postMessage(data, targetOrigin) { messages.push({ data, targetOrigin }); },
};
const fakeWindow = {
  location: { origin },
  addEventListener(type, listener) { listeners.set(type, listener); },
  removeEventListener(type) { listeners.delete(type); },
  open(href) {
    this.openedUrl = href;
    child.location.pathname = new URL(href).pathname;
    return child;
  },
};
globalThis.document = { baseURI: origin + '/poster-prompt-pitch/app/' };

const token = 'test-only-dashboard-token';
const context = {
  activityId: 'premium-960',
  posterId: '30000000-0000-4000-8000-000000000001',
  sourceSystem: 'central',
  program: 'premium',
  mode: 'pdf',
};
openManagement('premium', 'he', token, fakeWindow, context);
const opened = new URL(fakeWindow.openedUrl);
assert.equal(opened.searchParams.get('archiveActivity'), context.activityId);
assert.equal(opened.searchParams.get('archivePoster'), context.posterId);
assert.equal(opened.searchParams.get('archiveSource'), context.sourceSystem);
assert.equal(opened.searchParams.get('archiveMode'), context.mode);
assert.equal(opened.searchParams.has('access_token'), false);
assert.equal(opened.searchParams.has('session'), false);
assert.equal(opened.href.includes(token), false);

const nonce = opened.searchParams.get('handoff');
listeners.get('message')({
  origin,
  source: child,
  data: { type: 'poster-management:ready', state: nonce },
});
assert.equal(messages.length, 1);
assert.equal(messages[0].targetOrigin, origin);
assert.equal(messages[0].data.access_token, token);
assert.equal(listeners.has('message'), false);

assert.throws(() => openManagement('unknown', 'he', token, fakeWindow), /denied/);
assert.throws(() => openManagement('premium', 'he', token, fakeWindow, {
  ...context,
  program: 'spacetech',
}), /invalid/);
console.log('PASS archive handoff keeps JWT out of URL and transfers it only by origin-checked postMessage');
