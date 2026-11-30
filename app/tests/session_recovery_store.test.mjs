import assert from 'node:assert/strict';
import { createModuleStore } from '../modules/contract.js';
const events=[];
globalThis.window={dispatchEvent:event=>events.push(event)};
globalThis.CustomEvent=class {constructor(type,{detail}){this.type=type;this.detail=detail;}};
let backup=null,cloudState={answer:'initial'},offline=true,quota=false,reads=0;
const recovery={
  async read(){reads++;return structuredClone(backup);},
  async write(value){if(quota)throw Error('quota');backup=structuredClone(value);return true;},
  async remove(){backup=null;},
};
const cloud={
  posterId:'group-a',recoveryStore:recovery,
  async readModule(){return structuredClone(cloudState);},
  async writeModule(value){if(offline)throw Error('network');cloudState=structuredClone(value);return true;},
};
let store=createModuleStore('premium','research',cloud);
await store.read();
await assert.rejects(store.write({answer:'unsaved answer'}),/network/);
assert.equal(store.canLeave(),true,'encrypted snapshot permits a safe locked navigation');
assert.equal(backup.state.answer,'unsaved answer');
store=createModuleStore('premium','research',cloud);
assert.equal((await store.read()).state.answer,'unsaved answer');
assert.equal(events.at(-1).type,'poster:recovery-pending');
offline=false;
await store.write({answer:'recovered answer'});
assert.equal(backup,null);
assert.equal(cloudState.answer,'recovered answer');
offline=true;quota=true;
await assert.rejects(store.write({answer:'only in memory'}),/network/);
assert.equal(store.canLeave(),false,'when cloud and encryption fail the page must remain locked in memory');
const before=reads;
await assert.rejects(createModuleStore('premium','research',{
  ...cloud,async readModule(){throw Error('denied');},
}).read(),/denied/);
assert.equal(reads,before,'never decrypt a draft before group authorization succeeds');
quota=false;
backup={posterId:'group-a',pending:true,baseState:{answer:'old'},state:{answer:'offline copy'}};
events.length=0;
store=createModuleStore('premium','research',cloud);
assert.equal((await store.read()).state.answer,'recovered answer');
assert.equal(events[0].type,'poster:recovery-conflict');
assert.equal(backup.state.answer,'offline copy','do not silently delete conflicting work');
offline=false;
await events[0].detail.restore();
assert.equal(cloudState.answer,'offline copy');
assert.equal(backup,null);
console.log('PASS restore after reauth, secure offline recovery, conflict confirmation and in-memory lock on quota failure');
