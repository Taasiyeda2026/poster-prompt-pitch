import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createEncryptedRecovery } from '../core/cloud/secure-recovery.js';

if (!globalThis.crypto) globalThis.crypto=webcrypto;
const values=new Map(),records=new Map();
globalThis.sessionStorage={
  getItem:key=>values.get(key)??null,
  setItem:(key,value)=>values.set(key,value),
  removeItem:key=>values.delete(key),
};
globalThis.window={posterDrafts:{
  read:async key=>structuredClone(records.get(key)),
  write:async(key,value)=>{records.set(key,structuredClone(value));return true;},
  remove:async key=>records.delete(key),
}};
const recovery=createEncryptedRecovery('premium','group-a','research');
const snapshot={pending:true,state:{answer:'private student draft'},revision:4};
await recovery.write(snapshot);
assert.deepEqual(await recovery.read(),snapshot);
assert.equal(JSON.stringify([...records.values()]).includes('private student draft'),false);
assert.equal(JSON.stringify([...values.values()]).includes('private student draft'),false);
assert.equal(await createEncryptedRecovery('premium','group-b','research').read(),null);
assert.equal(await createEncryptedRecovery('spacetech','group-a','research').read(),null);
const [id,encrypted]=[...records.entries()][0];
records.set(id,{...encrypted,ciphertext:encrypted.ciphertext.replace(/^../,encrypted.ciphertext.startsWith('00')?'01':'00')});
await assert.rejects(recovery.read());
records.set(id,encrypted);
values.clear();
await assert.rejects(recovery.read(),/recovery_key_unavailable/);
assert.equal(records.has(id),true,'failed decryption must never delete unsaved work');
await recovery.remove();
assert.equal(records.size,0);
console.log('PASS encrypted recovery, tamper rejection, group/course isolation and retained locked snapshots');
