import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = new EventTarget();
const store = new Map();
globalThis.sessionStorage = {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
const { createProjectAutosave } = await import('../core/cloud/biomimicry-autosave.js');
const { createModuleCloudApi } = await import('../core/cloud/module-cloud.js');
const { clearGroupSession } = await import('../core/cloud/group-session.js');
const { bindExistingProjectModule } = await import('../modules/biomimicry/existing-module-cloud.js');
const { allSettledLimited, contentKey, watchAccess } = await import('../core/cloud/request-savings.js');

const tick = () => new Promise(resolve => setImmediate(resolve));
const guarded = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

function project(t, initial = { revision: 3, status: 'in_progress', state: { a: '1', b: { c: '2', d: '3' } } }, extra = {}) {
  const writes = [];
  const phases = [];
  const control = { fail: null, gate: null, reply: null };
  const api = {
    ...extra,
    async write(request) {
      writes.push(structuredClone(request));
      if (control.gate) await control.gate;
      if (control.fail) throw new Error(control.fail);
      return control.reply ?? { ...request, revision: request.revision + 1 };
    },
  };
  const editor = createProjectAutosave(api, initial, phase => phases.push(phase), { delay: 60000 });
  t.after(() => editor.dispose());
  const save = (state, status) => { editor.edit(state, status); return editor.flush(); };
  return { editor, writes, phases, control, save, initial };
}

test('content keys ignore key order but keep array order', () => {
  assert.equal(contentKey({ a: 1, b: { c: 2, d: 3 } }), contentKey({ b: { d: 3, c: 2 }, a: 1, e: undefined }));
  assert.notEqual(contentKey({ a: [1, 2] }), contentKey({ a: [2, 1] }));
  assert.equal(contentKey(null), null);
});

test('identical project edits write once and still report saved', async t => {
  const p = project(t);
  for (let i = 0; i < 10; i++) {
    p.editor.edit(i % 2 ? { x: '1', y: '2' } : { y: '2', x: '1' });
    assert.equal(await p.editor.flush(), true);
    assert.equal(p.phases.at(-1), 'saved');
    assert.equal(p.editor.dirty, false);
    assert.equal(guarded(), false);
  }
  assert.equal(p.writes.length, 1);
  assert.equal(p.editor.revision, 4);
});

test('the initial baseline survives mutation and status changes are written', async t => {
  const p = project(t);
  await p.save({ b: { d: '3', c: '2' }, a: '1' });
  assert.equal(p.writes.length, 0);
  await p.save(p.initial.state, 'completed');
  assert.equal(p.writes.length, 1);
  p.initial.state.a = 'mutated';
  await p.save(p.initial.state, 'completed');
  assert.equal(p.writes.length, 2);
});

test('failed or ambiguous writes disable skipping', async t => {
  const p = project(t);
  const original = structuredClone(p.initial.state);
  p.control.fail = 'network';
  assert.equal(await p.save({ a: 'other' }), false);
  assert.equal(guarded(), true);
  p.control.fail = null;
  assert.equal(await p.save(original), true);
  assert.equal(p.writes.length, 2);
  p.control.reply = { revision: 9 };
  await p.save({ a: 'ambiguous' });
  await p.save({ a: 'ambiguous' });
  assert.equal(p.writes.length, 4);
});

test('an edit during an in-flight write is compared with its outcome', async t => {
  const p = project(t);
  const original = structuredClone(p.initial.state);
  let release;
  p.control.gate = new Promise(resolve => { release = resolve; });
  const saving = p.save({ a: 'other' });
  p.editor.edit(original);
  assert.equal(p.editor.dirty, true);
  assert.equal(guarded(), true);
  p.control.gate = null;
  release();
  assert.equal(await saving, true);
  assert.deepEqual(p.writes.map(w => w.state), [{ a: 'other' }, original]);
  assert.equal(p.writes[1].revision, 4);
});

test('unknown baselines and conflicts always write', async t => {
  const unknown = project(t, { revision: 2 });
  await unknown.save({});
  assert.equal(unknown.writes.length, 1);

  const readOnly = project(t, undefined, { readOnly: true });
  await readOnly.save(readOnly.initial.state);
  assert.equal(readOnly.writes.length, 1);

  const p = project(t);
  p.control.fail = 'conflict';
  assert.equal(await p.save({ a: 'mine' }), false);
  p.control.fail = null;
  assert.equal(await p.save(p.initial.state), false);
  assert.equal(await p.editor.resolve({ revision: 7 }, { keepEdits: true }), true);
  assert.equal(p.writes.length, 2);
  assert.equal(p.writes[1].revision, 7);

  await p.editor.resolve({ revision: 10, status: 'in_progress', state: { a: 'cloud' } });
  await p.save({ a: 'cloud' });
  assert.equal(p.writes.length, 2);
});

test('module cloud writes skip acknowledged content only', async t => {
  t.after(() => clearGroupSession());
  const poster = { id: 'p1', code: '123456', revision: 1, state: { values: {}, media: {}, modules: {} } };
  const calls = [];
  let fail = false;
  const runtime = { async request(action, params) {
    calls.push(action);
    if (action === 'save') {
      if (fail) throw new Error('network');
      poster.state = structuredClone(params.state);
      poster.revision++;
    }
    return structuredClone(poster);
  } };
  const cloud = createModuleCloudApi({ runtime, access: { program: 'premium', session: 's' }, poster: structuredClone(poster), moduleId: 'prompt' });
  assert.equal(await cloud.readModule(), null);
  for (let i = 0; i < 10; i++) await cloud.writeModule(i % 2 ? { a: 1, b: 2 } : { b: 2, a: 1 });
  assert.equal(calls.filter(c => c === 'save').length, 1);
  fail = true;
  await assert.rejects(cloud.writeModule({ a: 5 }), /network/);
  fail = false;
  await cloud.writeModule({ a: 1, b: 2 });
  assert.equal(calls.filter(c => c === 'save').length, 3);
});

test('legacy project adapter skips only matching in-progress content', async t => {
  let writes = 0;
  let current = { revision: 2, status: 'completed', state: { a: 1 } };
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const { p_action: action, p } = JSON.parse(options.body);
    if (action === 'save') current = { revision: ++writes + 2, status: p.status, state: p.state };
    return Response.json(current);
  });
  const cloud = bindExistingProjectModule({
    access: { program: 'biomimicry-elementary', session: 's' },
    runtime: { url: 'https://fixture.test', publishableKey: 'k' }, poster: { id: 'x', state: {} },
  }, 'pitch', 'he');
  await cloud.readModule();
  await cloud.writeModule({ a: 1 });
  await cloud.writeModule({ a: 1 });
  assert.equal(writes, 1);
});

test('limited allSettled caps concurrency and keeps order and failures', async () => {
  let running = 0, peak = 0;
  const results = await allSettledLimited([0, 1, 2, 3, 4, 5, 6, 7], 2, async i => {
    peak = Math.max(peak, ++running);
    await new Promise(resolve => setTimeout(resolve, 8 - i));
    running--;
    if (i === 3) throw new Error('denied');
    return i;
  });
  assert.equal(peak, 2);
  assert.deepEqual(results.map(r => r.value ?? r.reason.message), [0, 1, 2, 'denied', 4, 5, 6, 7]);
  assert.deepEqual(await allSettledLimited([], 2, () => 1), []);
});

test('access polling pauses while hidden and merges the return events', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  let polls = 0, local = 0, outcome;
  watchAccess({ win, doc, recheck: async () => { polls++; return outcome; }, checkLocal: () => { local++; } });
  const show = visible => { doc.hidden = !visible; doc.dispatchEvent(new Event('visibilitychange')); };
  const focus = () => win.dispatchEvent(new Event('focus'));

  t.mock.timers.tick(60000);
  assert.equal(polls, 1);
  show(false);
  for (let i = 0; i < 10; i++) t.mock.timers.tick(60000);
  assert.equal(polls, 1);
  assert.equal(local, 10);

  show(true);
  assert.equal(polls, 2);
  focus();
  assert.equal(polls, 2);
  focus();
  assert.equal(polls, 3);

  show(false);
  focus();
  show(true);
  assert.equal(polls, 4);

  outcome = false;
  show(false);
  show(true);
  await tick();
  focus();
  assert.equal(polls, 6);
});

test('poster rechecks keep the current session and bearer, with fallback only for a missing RPC', async t => {
  window.posterCloudConfig = { url: 'https://example.invalid', publishableKey: 'test' };
  window.posterProfile = { program: 'spacetech' };
  const { checkPosterAccess } = await import('../core/cloud/transport.js');
  const calls = [], replies = [
    [200, { ok: true }], [200, { error: 'denied' }], [403, {}], [503, {}],
    [404, { code: 'PGRST202' }], [200, { error: 'denied' }],
  ];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    const [status, json] = replies.shift();
    return Response.json(json, { status });
  });
  await checkPosterAccess('group', { session: 'test-session' });
  assert.deepEqual(calls[0].body.p, { id: 'group', program: 'spacetech', session: 'test-session' });
  for (const err of [/denied/, /denied/, /network/, /denied/]) {
    await assert.rejects(checkPosterAccess('staff', { bearer: 'fixture' }), err);
  }
  assert.equal(calls.length, 6);
  assert.ok(calls.slice(0, 5).every(call => call.url.endsWith('/central_poster_check_access')));
  assert.ok(calls.slice(1).every(call => call.headers.Authorization === 'Bearer fixture'));
  assert.deepEqual(calls.at(-1).body, { p_action: 'load', p: { id: 'staff', program: 'spacetech' } });
});
