import assert from 'node:assert/strict';
import {
  saveGroupSession, loadGroupSession, clearGroupSession,
  saveStaffModuleContext, loadStaffModuleContext, clearStaffModuleContext,
  saveResumeContext, peekResumeContext, takeResumeContext,
} from '../core/cloud/group-session.js';

const data = new Map();
globalThis.sessionStorage = {
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value),
  removeItem: key => data.delete(key),
};
for (const program of ['premium', 'spacetech']) {
  saveGroupSession({ program, posterId: `${program}-group`, session: `${program}-token`, code: '123456' });
  saveStaffModuleContext({ program, posterId: `${program}-staff-group`, bearer: 'test-only', moduleId: 'research' });
  saveResumeContext(program, { posterId: `${program}-group`, moduleId: 'pitch', language: 'ar' });
}
assert.equal(loadGroupSession('premium').session, 'premium-token');
assert.equal(loadGroupSession('spacetech').session, 'spacetech-token');
assert.equal(loadStaffModuleContext('premium').posterId, 'premium-staff-group');
assert.equal(loadStaffModuleContext('spacetech').posterId, 'spacetech-staff-group');
assert.equal([...data.values()].some(value => value.includes('123456')), false);
clearGroupSession('premium');
clearStaffModuleContext('premium');
assert.equal(loadGroupSession('premium'), null);
assert.equal(loadStaffModuleContext('premium'), null);
assert.equal(loadGroupSession('spacetech').posterId, 'spacetech-group');
assert.equal(loadStaffModuleContext('spacetech').posterId, 'spacetech-staff-group');
assert.equal(takeResumeContext('premium', 'wrong-group'), null);
assert.equal(peekResumeContext('premium').language, 'ar');
assert.equal(takeResumeContext('premium', 'premium-group').moduleId, 'pitch');
assert.equal(peekResumeContext('premium'), null);
assert.equal(peekResumeContext('spacetech').moduleId, 'pitch');

data.clear();
data.set('central_group_session_v1', JSON.stringify({
  program: 'premium', posterId: 'legacy-group', session: 'legacy-session', code: '654321',
}));
assert.equal(loadGroupSession('spacetech'), null);
assert.equal(loadGroupSession('premium').posterId, 'legacy-group');
assert.equal(loadGroupSession('premium').code, undefined);
assert.equal(data.has('central_group_session_v1'), false);
assert.equal([...data.values()].some(value => value.includes('654321')), false);
console.log('PASS course-isolated sessions, staff contexts, resume destinations and legacy code removal');
