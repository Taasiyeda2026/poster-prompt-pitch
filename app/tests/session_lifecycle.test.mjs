import assert from 'node:assert/strict';
import { startSessionLifecycle } from '../core/cloud/session-lifecycle.js';

// Deterministic DOM and clock; no server, real credentials or 90-minute wait.
let clock = 1700000000000;
const realNow = Date.now;
Date.now = () => clock;
const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
const nodes = [];
class Node extends EventTarget {
  constructor(tag) {
    super();
    this.tag = tag;
    this.style = {};
    this.children = [];
    this.open = false;
  }
  append(...children) { this.children.push(...children); }
  setAttribute() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  remove() {}
}
globalThis.document = {
  createElement(tag) {
    const node = new Node(tag);
    nodes.push(node);
    return node;
  },
  body: new Node('body'),
};
const timers = new Map();
let nextTimer = 0;
globalThis.window = new EventTarget();
window.setInterval = fn => { timers.set(++nextTimer, fn); return nextTimer; };
window.clearInterval = id => timers.delete(id);
const messages = [];
const channels = [];
globalThis.BroadcastChannel = class extends EventTarget {
  constructor() { super(); channels.push(this); }
  postMessage(data) { messages.push(data); }
  close() {}
};
const tick = () => { for (const fn of timers.values()) fn(); };
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const minute = 60000;

try {
  const order = [];
  const lifecycle = startSessionLifecycle({
    beforeLock: async () => { order.push('save'); return true; },
    onLock: async ({ reason, saved }) => { order.push(`lock:${reason}:${saved}`); },
  });
  const dialog = nodes.find(node => node.tag === 'dialog');
  clock += 84 * minute;
  tick();
  assert.equal(dialog.open, false);
  clock += minute;
  tick();
  assert.equal(dialog.open, true);
  assert.equal(dialog.children[2].textContent, 'הנעילה בעוד 05:00');
  lifecycle.touch();
  assert.equal(dialog.open, false);
  clock += 89 * minute;
  tick();
  assert.deepEqual(order, []);
  clock += minute;
  tick();
  await settle();
  assert.deepEqual(order, ['save', 'lock:idle:true']);
  tick();
  await settle();
  assert.equal(order.length, 2);
  lifecycle.stop();
  assert.equal(timers.size, 0);

  // Refresh must retain the idle deadline rather than grant another 90 minutes.
  clock += minute;
  let reloadedLocked = false;
  const reloaded = startSessionLifecycle({ onLock: () => { reloadedLocked = true; } });
  await settle();
  assert.equal(reloadedLocked, true);
  reloaded.stop();

  storage.clear();
  let failedSave;
  const failed = startSessionLifecycle({
    getLanguage: () => 'ar',
    beforeLock: () => { throw new Error('network'); },
    onLock: result => { failedSave = result; },
  });
  clock += 85 * minute;
  tick();
  const arabicDialog = nodes.filter(node => node.tag === 'dialog').at(-1);
  assert.match(arabicDialog.children[2].textContent, /05:00/);
  assert.match(arabicDialog.children[0].textContent, /ستنتهي/);
  clock += 5 * minute;
  tick();
  await settle();
  assert.equal(failedSave.saved, false);
  failed.stop();

  storage.clear();
  let remoteSaved = false;
  const remote = startSessionLifecycle({
    beforeLock: () => { remoteSaved = true; },
  });
  const broadcastsBefore = messages.length;
  const event = new Event('message');
  event.data = { type: 'lock', reason: 'idle' };
  channels.at(-1).dispatchEvent(event);
  await settle();
  assert.equal(remoteSaved, true);
  assert.equal(messages.length, broadcastsBefore, 'remote lock must not create a broadcast loop');
  remote.stop();

  storage.clear();
  const exitOrder = [];
  const exit = startSessionLifecycle({
    beforeLock: () => exitOrder.push('save'),
    onLock: ({ reason }) => exitOrder.push(reason),
  });
  await exit.lock('exit');
  assert.deepEqual(exitOrder, ['exit']);
  exit.stop();
  console.log('PASS 85-minute warning, 90-minute lock, renewal, refresh, Hebrew/Arabic, save failure and remote lock');
} finally {
  Date.now = realNow;
}
