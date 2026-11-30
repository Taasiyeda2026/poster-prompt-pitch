import assert from 'node:assert/strict';
import { createModuleStore, modulePosterValues } from '../modules/contract.js';

let stored = null;
let writes = [];
const cloud = {
  posterId:'fixture-group',
  recoveryStore:{
    async read(){return null;},
    async write(){return true;},
    async remove(){},
  },
  async readModule() { return stored; },
  async readPosterValues() { return { 'poster-project': 'group A' }; },
  async writeModule(state) {
    writes.push(state);
    if (state.fail) throw new Error('network');
    stored = state;
  },
};
// An injected group-scoped recovery store keeps the test independent of IndexedDB.
const a = createModuleStore('premium', 'prompt', cloud);
assert.equal(await a.read(), null);
assert.deepEqual(await modulePosterValues('premium', cloud), {'poster-project':'group A'});
const draft = { answer: 'group A' };
const first = a.write(draft);
draft.answer = 'changed';
await first;
assert.deepEqual(await a.read(), {state:{answer:'group A'}});
await assert.rejects(a.write({fail:true}), /network/);
await a.write({answer:'retry'});
assert.equal(writes.at(-1).answer, 'retry');
const b = createModuleStore('premium', 'prompt', {...cloud, async readModule(){return null;}});
assert.equal(await b.read(), null);
await assert.rejects(createModuleStore('premium','pitch',{...cloud,readOnly:true}).write({}), /Read-only/);
await assert.rejects(createModuleStore('premium','research',{...cloud, async readModule(){throw Error('denied');}}).read(),/denied/);
console.log('PASS group-scoped cloud drafts, restore, retry, read-only, fail-closed');
